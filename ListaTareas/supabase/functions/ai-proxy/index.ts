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
 * Variables de entorno (secrets) requeridas:
 * - GEMINI_API_KEY
 * - GROQ_API_KEY
 * - SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY (Supabase las inyecta)
 * Opcionales: ALLOWED_ORIGINS, AI_DAILY_LIMIT, AI_DAILY_EMBED_LIMIT, APP_TIMEZONE
 *
 * Despliegue:
 *   supabase secrets set GEMINI_API_KEY=... GROQ_API_KEY=...
 *   supabase functions deploy ai-proxy
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeadersFor, isForbiddenOrigin } from '../_shared/cors.ts';
import { consumeAIQuota, DAILY_LIMIT_MESSAGE } from '../_shared/quota.ts';

const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

const ALLOWED_GEMINI_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.5-flash-image',
  'gemini-embedding-001',
]);

// pdf_chunks.embedding es vector(768): se pide esa dimensión al modelo de embeddings
const EMBEDDING_DIMENSIONS = 768;
// Groq retiró los modelos Llama 3.x en agosto de 2026
const ALLOWED_GROQ_MODELS = new Set(['openai/gpt-oss-120b', 'openai/gpt-oss-20b']);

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

async function callGemini(req: GeminiRequest, json: Reply): Promise<Response> {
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

  const upstream = await fetch(`${GEMINI_BASE_URL}/${req.model}:${req.operation}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
    body: JSON.stringify(body),
  });
  // Se reenvía el código de estado (p. ej. 429) para que el cliente lo detecte
  return json(await upstream.json().catch(() => ({})), upstream.status);
}

async function callGroq(req: GroqRequest, json: Reply): Promise<Response> {
  if (!GROQ_API_KEY) return json({ error: 'GROQ_API_KEY no configurada en el servidor' }, 500);
  if (!ALLOWED_GROQ_MODELS.has(req.model)) return json({ error: `Modelo no permitido: ${req.model}` }, 400);
  if (!Array.isArray(req.messages) || req.messages.length === 0) return json({ error: 'messages requerido' }, 400);
  const totalChars = req.messages.reduce((n, m) => n + (typeof m?.content === 'string' ? m.content.length : 0), 0);
  if (totalChars > MAX_PROMPT_CHARS) return json({ error: 'prompt demasiado largo' }, 413);

  const upstream = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROQ_API_KEY}` },
    body: JSON.stringify({
      model: req.model,
      messages: req.messages.map((m) => ({ role: m.role, content: m.content })),
      temperature: typeof req.temperature === 'number' ? req.temperature : 0.7,
      // gpt-oss razona antes de responder: con esfuerzo bajo el razonamiento no se come la respuesta
      reasoning_effort: 'low',
      max_completion_tokens: Math.min((req.max_tokens ?? 2000) + 1000, MAX_GROQ_TOKENS + 1000),
    }),
  });
  return json(await upstream.json().catch(() => ({})), upstream.status);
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

    if (payload?.provider === 'gemini') return await callGemini(payload as GeminiRequest, json);
    if (payload?.provider === 'groq') return await callGroq(payload as GroqRequest, json);
    return json({ error: 'provider inválido' }, 400);
  } catch (err) {
    console.error('ai-proxy error:', err);
    return json({ error: err instanceof Error ? err.message : 'Error interno' }, 500);
  }
});
