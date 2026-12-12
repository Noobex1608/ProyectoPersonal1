/**
 * Fallback entre proveedores de texto de `ai-proxy`.
 *
 * Si el proveedor pedido se queda sin cuota, falla o no responde, la misma
 * conversación se envía a los otros (Groq, Cloudflare Workers AI y Gemini).
 * La respuesta se convierte al formato del proveedor pedido, así el cliente
 * no nota el cambio.
 *
 * Solo funciones puras: sin Deno ni red, para poder probarlas con Vitest.
 */

export type ChatRole = 'system' | 'user' | 'assistant';
export type ChatMessage = { role: ChatRole; content: string };

/** Estado que se usa cuando la llamada ni siquiera obtuvo respuesta (red o tiempo agotado). */
export const NETWORK_FAILURE_STATUS = 0;

/**
 * ¿Merece la pena probar con el otro proveedor? Solo cuando el fallo es del
 * proveedor (cuota, caída, tiempo agotado), no cuando la petición está mal.
 */
export function shouldFallback(status: number): boolean {
  return status === NETWORK_FAILURE_STATUS || status === 408 || status === 429 || status >= 500;
}

/** Cuerpo de Gemini `generateContent` equivalente a una conversación de chat. */
export function chatToGeminiBody(messages: ChatMessage[], temperature: number, maxTokens: number) {
  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n');
  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));

  return {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    // Gemini exige al menos un turno de usuario
    contents: contents.length > 0 ? contents : [{ role: 'user', parts: [{ text: system }] }],
    generationConfig: {
      temperature,
      maxOutputTokens: maxTokens,
      // Igual que gpt-oss con razonamiento bajo: respuesta directa y rápida
      thinkingConfig: { thinkingBudget: 0 },
    },
  };
}

/** Texto de una respuesta de Gemini `generateContent`. */
export function geminiText(data: unknown): string {
  const parts = (data as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }> })
    ?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('');
}

/** Texto de una respuesta de chat de Groq (formato OpenAI). */
export function chatText(data: unknown): string {
  const content = (data as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]?.message?.content;
  return typeof content === 'string' ? content : '';
}

/**
 * Texto de una respuesta de Cloudflare Workers AI. Su endpoint compatible con
 * OpenAI responde como Groq, pero se aceptan también el formato nativo
 * (`result.response`) y el de la Responses API (`output_text` / `output`).
 */
export function cloudflareText(data: unknown): string {
  const fromChat = chatText(data) || chatText((data as { result?: unknown })?.result);
  if (fromChat) return fromChat;

  const d = data as { result?: { response?: unknown }; response?: unknown; output_text?: unknown; output?: unknown };
  for (const candidate of [d?.result?.response, d?.response, d?.output_text]) {
    if (typeof candidate === 'string' && candidate) return candidate;
  }
  if (Array.isArray(d?.output)) {
    return d.output
      .filter((item: { type?: unknown }) => item?.type === 'message')
      .flatMap((item: { content?: unknown }) => (Array.isArray(item.content) ? item.content : []))
      .map((part: { text?: unknown }) => (typeof part?.text === 'string' ? part.text : ''))
      .join('');
  }
  return '';
}

/** Respuesta en formato OpenAI (la que espera el cliente de Groq) a partir de texto. */
export function toChatResponse(text: string, model: string) {
  return {
    object: 'chat.completion',
    model,
    choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }],
    fallback: true,
  };
}

/** Respuesta en formato Gemini (la que espera el cliente de Gemini) a partir de texto. */
export function toGeminiResponse(text: string, model: string) {
  return {
    candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP', index: 0 }],
    modelVersion: model,
    fallback: true,
  };
}
