import { AIDailyLimitError, AIProxyError } from './aiProxy'

/**
 * Traduce los errores de IA a algo que el usuario pueda entender y decidir:
 * se clasifican por `AIProxyError.status` (nunca buscando "429" en el texto).
 */

export type AIErrorKind =
  /** Límite diario de Apunta: no sirve reintentar hasta mañana */
  | 'limit'
  /** El proveedor (Gemini/Groq) está saturado: reintentar en un rato */
  | 'busy'
  /** Sesión caducada o sin permiso */
  | 'auth'
  /** Sin conexión a internet */
  | 'offline'
  /** Cualquier otro fallo */
  | 'other'

export interface AIErrorInfo {
  kind: AIErrorKind
  title: string
  message: string
  /** Si tiene sentido ofrecer «Reintentar» */
  retryable: boolean
}

export const DAILY_LIMIT_TITLE = 'Llegaste al límite diario de IA'
export const DAILY_LIMIT_TEXT = 'Se reinicia mañana. Mientras tanto puedes seguir usando el resto de Apunta.'

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

/** Encuentra el AIProxyError aunque venga envuelto en `cause`. */
function proxyErrorOf(error: unknown): AIProxyError | null {
  let current: unknown = error
  for (let depth = 0; current && depth < 4; depth++) {
    if (current instanceof AIProxyError) return current
    current = (current as { cause?: unknown }).cause
  }
  return null
}

/**
 * Clasifica un error de IA. `fallback` es el mensaje para errores sin
 * información útil (p. ej. «No se pudo generar el resumen»).
 */
export function classifyAIError(error: unknown, fallback: string): AIErrorInfo {
  const proxyError = proxyErrorOf(error)

  if (proxyError instanceof AIDailyLimitError) {
    return { kind: 'limit', title: DAILY_LIMIT_TITLE, message: DAILY_LIMIT_TEXT, retryable: false }
  }
  if (isOffline() || (error instanceof TypeError && /fetch|network/i.test(error.message))) {
    return {
      kind: 'offline',
      title: 'Sin conexión',
      message: 'Las funciones de IA necesitan internet. Vuelve a intentarlo cuando tengas conexión.',
      retryable: true,
    }
  }
  if (proxyError) {
    const { status } = proxyError
    if (status === 429) {
      return {
        kind: 'busy',
        title: 'La IA está saturada',
        message: 'Hay demasiadas peticiones ahora mismo. Espera un minuto y vuelve a intentarlo.',
        retryable: true,
      }
    }
    if (status === 401 || status === 403) {
      return {
        kind: 'auth',
        title: 'Tu sesión caducó',
        message: 'Vuelve a iniciar sesión para seguir usando la IA.',
        retryable: false,
      }
    }
    if (status >= 500) {
      return {
        kind: 'busy',
        title: 'La IA no responde',
        message: 'El servicio de IA falló por su lado. Inténtalo de nuevo en un momento.',
        retryable: true,
      }
    }
  }
  return { kind: 'other', title: fallback, message: 'Inténtalo de nuevo en un momento.', retryable: true }
}

/** Mensaje en una línea, para avisos breves (toasts, el bot…). */
export function describeAIError(error: unknown, fallback: string): string {
  const info = classifyAIError(error, fallback)
  return info.kind === 'other' ? `${fallback}. ${info.message}` : `${info.title}. ${info.message}`
}

/** Si el error es el límite diario (no tiene sentido reintentar ni cambiar de proveedor). */
export function isDailyLimit(error: unknown): boolean {
  return proxyErrorOf(error) instanceof AIDailyLimitError
}
