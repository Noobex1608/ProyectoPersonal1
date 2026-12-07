import { isOffline } from './networkError'

/**
 * Abrir la app sin conexión con la sesión caducada.
 *
 * El token de acceso de Supabase dura una hora. Si la app estaba cerrada más
 * tiempo, al abrirla supabase-js intenta renovarlo y, sin red, reintenta durante
 * unos 25 s antes de rendirse y dar la sesión por perdida: la pantalla se queda en
 * blanco y luego manda al login, que tampoco funciona sin red.
 *
 * Sin conexión no hace falta renovarlo: las lecturas salen de la copia del service
 * worker y las escrituras se guardan para después (utils/outbox). Así que, mientras
 * no hay red, la sesión guardada se presenta como vigente un rato más. Solo en la
 * lectura: lo guardado no cambia, y al volver la red supabase-js ve la fecha real
 * y renueva el token como siempre.
 */

/** Margen que se da a la sesión sin red: de sobra para que supabase-js no intente renovarla */
const OFFLINE_GRACE_SECONDS = 60 * 60

/** La sesión guardada, con la caducidad aplazada si ya venció (o está por vencer). */
export function extendSessionForOffline(raw: string, now: number = Date.now()): string {
  try {
    const session = JSON.parse(raw)
    if (!session || typeof session.expires_at !== 'number' || !session.refresh_token) return raw
    const until = Math.floor(now / 1000) + OFFLINE_GRACE_SECONDS
    if (session.expires_at >= until) return raw
    return JSON.stringify({ ...session, expires_at: until })
  } catch {
    return raw
  }
}

/** Almacenamiento de la sesión para supabase-js: localStorage, salvo lo de arriba sin red. */
export function offlineAwareStorage(storage: Storage) {
  return {
    getItem(key: string): string | null {
      const value = storage.getItem(key)
      // sb-<proyecto>-auth-token es la sesión; el resto de claves (-user, -code-verifier) se dejan
      if (value && key.endsWith('-auth-token') && isOffline()) return extendSessionForOffline(value)
      return value
    },
    setItem(key: string, value: string) {
      storage.setItem(key, value)
    },
    removeItem(key: string) {
      storage.removeItem(key)
    }
  }
}
