/**
 * Edge Function: ai-proxy
 *
 * Proxy autenticado hacia Gemini y Groq para que las claves de API
 * NUNCA lleguen al navegador. Solo usuarios con sesión válida de Supabase
 * pueden usarlo, y solo con los modelos de la lista permitida.
 *
 * Cada usuario tiene un límite diario de llamadas (ver _shared/quota.ts) y
 * solo los orígenes de ALLOWED_ORIGINS pueden llamarlo desde el navegador.
 *
 * Fallback de texto (ver _shared/aiFallback.ts): si el proveedor pedido falla
 * por cuota, caída o tiempo agotado, responden los otros en el formato del pedido:
 *   Groq   → Cloudflare Workers AI → Gemini
 *   Gemini → Groq → Cloudflare Workers AI
 * Imágenes y embeddings no tienen fallback.
 *
 * Variables de entorno (secrets) requeridas:
 * - GEMINI_API_KEY
 * - GROQ_API_KEY
 * - SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY (Supabase las inyecta)
 * Opcionales: ALLOWED_ORIGINS, AI_DAILY_LIMIT, AI_DAILY_EMBED_LIMIT, APP_TIMEZONE,
 * CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_API_TOKEN (sin ellos no se usa Cloudflare)
 *
 * Despliegue:
 *   supabase secrets set GEMINI_API_KEY=... GROQ_API_KEY=...
 *   supabase functions deploy ai-proxy
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeadersFor, isForbiddenOrigin } from '../_shared/cors.ts';
import { consumeAIQuota, DAILY_LIMIT_MESSAGE } from '../_shared/quota.ts';
import {
  chatText,
  chatToGeminiBody,
  cloudflareText,
  geminiText,
  NETWORK_FAILURE_STATUS,
  shouldFallback,
  toChatResponse,
  toGeminiResponse,
  type ChatMessage,
} from '../_shared/aiFallback.ts';

const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const CLOUDFLARE_ACCOUNT_ID = Deno.env.get('CLOUDFLARE_ACCOUNT_ID') ?? '';
const CLOUDFLARE_API_TOKEN = Deno.env.get('CLOUDFLARE_API_TOKEN') ?? '';
const CLOUDFLARE_ENABLED = Boolean(CLOUDFLARE_ACCOUNT_ID && CLOUDFLARE_API_TOKEN);
const CLOUDFLARE_MODEL = '@cf/openai/gpt-oss-120b';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

const GEMINI_TEXT_MODEL = 'gemini-2.5-flash';
const ALLOWED_GEMINI_MODELS = new Set([
  GEMINI_TEXT_MODEL,
  'gemini-2.5-flash-image',
  'gemini-embedding-001',
]);

// pdf_chunks.embedding es vector(768): se pide esa dimensión al modelo de embeddings
const EMBEDDING_DIMENSIONS = 768;
// Groq retiró los modelos Llama 3.x en agosto de 2026
const ALLOWED_GROQ_MODELS = new Set(['openai/gpt-oss-120b', 'openai/gpt-oss-20b']);
const GROQ_FALLBACK_MODEL = 'openai/gpt-oss-120b';

// Tiempo máximo por proveedor. Toda la cadena (pedido + respaldos) termina antes
// de REQUEST_BUDGET_MS, por debajo del límite de 150 s de la función.
const GROQ_TIMEOUT_MS = 30_000;
const GEMINI_TIMEOUT_MS = 75_000;
const BACKUP_TIMEOUT_MS: Record<string, number> = { Groq: 30_000, Cloudflare: 45_000, Gemini: 60_000 };
const REQUEST_BUDGET_MS = 140_000;
// Con menos tiempo que esto no vale la pena empezar otro respaldo
const MIN_BACKUP_TIME_MS = 5_000;

// Límite de tamaño del prompt para evitar abuso
const MAX_PROMPT_CHARS = 200_000;
const MAX_GROQ_TOKENS = 4000;

type Reply = (body: unknown, status?: number) => Response;

/** Crea la función de respuesta con las cabeceras CORS de esta petición. */
function replyWith(corsHeaders: Record<string, string>): Reply {
  return (body, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
}

type GeminiRequest = {
  provider: 'gemini';
  operation: 'generateContent' | 'embedContent';
  model: string;
  prompt: string;
};

type GroqRequest = {
  provider: 'groq';
  model: string;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  temperature?: number;
  max_tokens?: number;
};

type Upstream = { status: number; data: unknown };

/** Un proveedor de respaldo: cómo llamarlo y cómo leer el texto de su respuesta. */
type Backup = { name: string; enabled: boolean; run: (timeoutMs: number) => Promise<Upstream>; text: (data: unknown) => string };

/** POST con tiempo límite; un fallo de red o de tiempo se devuelve como estado 0. */
async function postJSON(url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<Upstream> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  } catch (err) {
    console.error(`ai-proxy: sin respuesta de ${new URL(url).host}:`, err);
    return { status: NETWORK_FAILURE_STATUS, data: { error: { message: 'El servicio de IA no respondió a tiempo' } } };
  }
}

/** Reenvía la respuesta del proveedor con su código (p. ej. 429) para que el cliente lo detecte. */
function forward(upstream: Upstream, json: Reply): Response {
  return json(upstream.data, upstream.status === NETWORK_FAILURE_STATUS ? 504 : upstream.status);
}

/** Tiempo que le queda a la petición, para que la cadena de respaldos no pase el límite de la función. */
function remaining(deadline: number, providerTimeout: number): number {
  return Math.min(providerTimeout, deadline - Date.now());
}

function geminiRequest(model: string, operation: string, body: unknown, timeoutMs: number): Promise<Upstream> {
  return postJSON(`${GEMINI_BASE_URL}/${model}:${operation}`, { 'x-goog-api-key': GEMINI_API_KEY }, body, timeoutMs);
}

function groqChat(model: string, messages: ChatMessage[], temperature: number, maxTokens: number, timeoutMs: number): Promise<Upstream> {
  return postJSON(GROQ_API_URL, { Authorization: `Bearer ${GROQ_API_KEY}` }, {
    model,
    messages,
    temperature,
    // gpt-oss razona antes de responder: con esfuerzo bajo el razonamiento no se come la respuesta
    reasoning_effort: 'low',
    max_completion_tokens: Math.min(maxTokens, MAX_GROQ_TOKENS) + 1000,
  }, timeoutMs);
}

function cloudflareChat(messages: ChatMessage[], temperature: number, maxTokens: number, timeoutMs: number): Promise<Upstream> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/v1/chat/completions`;
  return postJSON(url, { Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}` }, {
    model: CLOUDFLARE_MODEL,
    messages,
    temperature,
    // Incluye margen para el razonamiento de gpt-oss, como en Groq
    max_tokens: Math.min(maxTokens, MAX_GROQ_TOKENS) + 1000,
  }, timeoutMs);
}

/**
 * Prueba los respaldos en orden y devuelve el texto del primero que responda.
 * Si ninguno responde, devuelve null y se reenvía el error original.
 */
async function tryBackups(primaryName: string, primary: Upstream, backups: Backup[], deadline: number): Promise<{ text: string; provider: string } | null> {
  for (const backup of backups) {
    if (!backup.enabled) continue;
    const timeoutMs = remaining(deadline, BACKUP_TIMEOUT_MS[backup.name] ?? 30_000);
    if (timeoutMs < MIN_BACKUP_TIME_MS) break;
    const result = await backup.run(timeoutMs);
    const text = result.status === 200 ? backup.text(result.data) : '';
    if (text) {
      console.warn(`ai-proxy: ${primaryName} falló (${primary.status}); respondió ${backup.name}`);
      return { text, provider: backup.name };
    }
    console.error(`ai-proxy: el respaldo ${backup.name} también falló (${result.status})`);
  }
  return null;
}

async function callGemini(req: GeminiRequest, json: Reply, deadline: number): Promise<Response> {
  if (!GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY no configurada en el servidor' }, 500);
  if (!ALLOWED_GEMINI_MODELS.has(req.model)) return json({ error: `Modelo no permitido: ${req.model}` }, 400);
  if (typeof req.prompt !== 'string' || !req.prompt) return json({ error: 'prompt requerido' }, 400);
  if (req.prompt.length > MAX_PROMPT_CHARS) return json({ error: 'prompt demasiado largo' }, 413);

  let body: unknown;
  if (req.operation === 'generateContent') {
    body = { contents: [{ role: 'user', parts: [{ text: req.prompt }] }] };
  } else if (req.operation === 'embedContent') {
    body = { content: { parts: [{ text: req.prompt }] }, outputDimensionality: EMBEDDING_DIMENSIONS };
  } else {
    return json({ error: 'operation inválida' }, 400);
  }

  const primary = await geminiRequest(req.model, req.operation, body, GEMINI_TIMEOUT_MS);
  // Solo el texto tiene equivalente en los otros proveedores: imágenes y embeddings no tienen fallback
  const isText = req.operation === 'generateContent' && req.model === GEMINI_TEXT_MODEL;
  if (!isText || !shouldFallback(primary.status)) return forward(primary, json);

  const messages: ChatMessage[] = [{ role: 'user', content: req.prompt }];
  const answer = await tryBackups('Gemini', primary, [
    { name: 'Groq', enabled: Boolean(GROQ_API_KEY), run: (t) => groqChat(GROQ_FALLBACK_MODEL, messages, 0.7, MAX_GROQ_TOKENS, t), text: chatText },
    { name: 'Cloudflare', enabled: CLOUDFLARE_ENABLED, run: (t) => cloudflareChat(messages, 0.7, MAX_GROQ_TOKENS, t), text: cloudflareText },
  ], deadline);
  return answer ? json(toGeminiResponse(answer.text, answer.provider)) : forward(primary, json);
}

async function callGroq(req: GroqRequest, json: Reply, deadline: number): Promise<Response> {
  if (!GROQ_API_KEY) return json({ error: 'GROQ_API_KEY no configurada en el servidor' }, 500);
  if (!ALLOWED_GROQ_MODELS.has(req.model)) return json({ error: `Modelo no permitido: ${req.model}` }, 400);
  if (!Array.isArray(req.messages) || req.messages.length === 0) return json({ error: 'messages requerido' }, 400);
  const totalChars = req.messages.reduce((n, m) => n + (typeof m?.content === 'string' ? m.content.length : 0), 0);
  if (totalChars > MAX_PROMPT_CHARS) return json({ error: 'prompt demasiado largo' }, 413);

  const messages: ChatMessage[] = req.messages.map((m) => ({ role: m.role, content: m.content }));
  const temperature = typeof req.temperature === 'number' ? req.temperature : 0.7;
  const maxTokens = req.max_tokens ?? 2000;

  const primary = await groqChat(req.model, messages, temperature, maxTokens, GROQ_TIMEOUT_MS);
  if (!shouldFallback(primary.status)) return forward(primary, json);

  // Cloudflare primero: corre el mismo gpt-oss, así la respuesta se parece más a la de Groq
  const answer = await tryBackups('Groq', primary, [
    { name: 'Cloudflare', enabled: CLOUDFLARE_ENABLED, run: (t) => cloudflareChat(messages, temperature, maxTokens, t), text: cloudflareText },
    {
      name: 'Gemini',
      enabled: Boolean(GEMINI_API_KEY),
      run: (t) => geminiRequest(GEMINI_TEXT_MODEL, 'generateContent', chatToGeminiBody(messages, temperature, maxTokens), t),
      text: geminiText,
    },
  ], deadline);
  return answer ? json(toChatResponse(answer.text, answer.provider)) : forward(primary, json);
}

Deno.serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  const json = replyWith(corsHeaders);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (isForbiddenOrigin(req)) return json({ error: 'Origen no permitido' }, 403);
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  // Verificar que la petición viene de un usuario autenticado
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json({ error: 'No autorizado' }, 401);

  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return json({ error: 'No autorizado' }, 401);

  const deadline = Date.now() + REQUEST_BUDGET_MS;
  try {
    const payload = await req.json();
    if (payload?.provider !== 'gemini' && payload?.provider !== 'groq') {
      return json({ error: 'provider inválido' }, 400);
    }

    // Límite diario por usuario: los embeddings (uno por fragmento de PDF) tienen su propio cupo
    const kind = payload.provider === 'gemini' && payload.operation === 'embedContent' ? 'embed' : 'generate';
    const quota = await consumeAIQuota(user.id, kind);
    if (!quota.allowed) {
      return json({ error: DAILY_LIMIT_MESSAGE, code: 'daily_limit', used: quota.used, limit: quota.limit }, 429);
    }

    if (payload?.provider === 'gemini') return await callGemini(payload as GeminiRequest, json, deadline);
    if (payload?.provider === 'groq') return await callGroq(payload as GroqRequest, json, deadline);
    return json({ error: 'provider inválido' }, 400);
  } catch (err) {
    console.error('ai-proxy error:', err);
    return json({ error: err instanceof Error ? err.message : 'Error interno' }, 500);
  }
});
