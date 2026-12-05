/**
 * Cliente de la Edge Function `ai-proxy`.
 * Las claves de Gemini y Groq viven solo en el servidor (Supabase secrets);
 * el navegador se autentica con la sesión del usuario.
 */
import { supabase } from '../lib/supabase'

const AI_PROXY_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-proxy`

export class AIProxyError extends Error {
  status: number
  data: any

  constructor(message: string, status: number, data: any) {
    super(message)
    this.name = 'AIProxyError'
    this.status = status
    this.data = data
  }
}

/** El usuario llegó a su límite diario de IA (lo impone la Edge Function). */
export class AIDailyLimitError extends AIProxyError {
  constructor(message: string, data: any) {
    super(message, 429, data)
    this.name = 'AIDailyLimitError'
  }
}

export function isDailyLimitError(error: unknown): error is AIDailyLimitError {
  return error instanceof AIDailyLimitError
}

export async function callAIProxy<T = any>(payload: Record<string, unknown>): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    throw new AIProxyError('Debes iniciar sesión para usar las funciones de IA', 401, null)
  }

  const response = await fetch(AI_PROXY_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
    },
    body: JSON.stringify(payload),
  })

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    if (response.status === 429 && data?.code === 'daily_limit') {
      throw new AIDailyLimitError(
        typeof data.error === 'string' ? data.error : 'Llegaste al límite diario de uso de IA. Se reinicia mañana.',
        data,
      )
    }
    const upstreamMessage = data?.error?.message || data?.error || response.statusText
    // Se incluye el código en el mensaje porque el código existente detecta "429" en error.message
    throw new AIProxyError(`[${response.status}] ${upstreamMessage}`, response.status, data)
  }

  return data as T
}

/** Llama a Gemini generateContent y devuelve la respuesta cruda de la API. */
export function geminiGenerateContent(model: string, prompt: string) {
  return callAIProxy({ provider: 'gemini', operation: 'generateContent', model, prompt })
}

/** Llama a Gemini embedContent y devuelve la respuesta cruda de la API. */
export function geminiEmbedContent(model: string, prompt: string) {
  return callAIProxy({ provider: 'gemini', operation: 'embedContent', model, prompt })
}
