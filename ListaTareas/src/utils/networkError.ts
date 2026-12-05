/**
 * Errores de red al guardar: sin conexión, fetch y Supabase devuelven textos técnicos
 * («TypeError: Failed to fetch») que no deben llegar a la pantalla.
 */

/** Cuando el cambio se guardó en el dispositivo para subirlo después (ver utils/outbox) */
export const OFFLINE_QUEUED_MESSAGE = 'Sin conexión: el cambio queda en el teléfono y se subirá al volver la red'

export const OFFLINE_SAVE_MESSAGE = 'Sin conexión: no se guardó el cambio. Inténtalo cuando vuelva la red.'

// Chrome: «Failed to fetch»; Firefox: «NetworkError…»; Safari: «Load failed»; Node: «fetch failed»
const NETWORK_TEXT = /failed to fetch|networkerror|load failed|fetch failed|network request failed/i

export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

export function isNetworkError(error: unknown): boolean {
  if (isOffline()) return true
  const message = typeof error === 'string' ? error : (error as { message?: unknown } | null)?.message
  return typeof message === 'string' && NETWORK_TEXT.test(message)
}

/** Mensaje para el usuario: el de sin conexión si es un fallo de red, si no `fallback`. */
export function saveErrorMessage(error: unknown, fallback: string): string {
  return isNetworkError(error) ? OFFLINE_SAVE_MESSAGE : fallback
}
