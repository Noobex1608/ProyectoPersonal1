/**
 * Vinculación de Telegram en curso, guardada en el dispositivo.
 *
 * Al pulsar «Abrir Telegram» el sistema pasa a Telegram y, sobre todo en móvil,
 * suele cerrar la PWA. Al volver se abriría en el inicio (start_url) sin el código
 * ni el paso abierto; con esto se retoma donde estaba. auth.ts la borra al cerrar sesión.
 */
export interface PendingTelegramLink {
  code: string
  expiresAt: number
}

const PREFIX = 'apunta:telegram-link:'

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function savePendingTelegramLink(userId: string, link: PendingTelegramLink): void {
  try {
    storage()?.setItem(PREFIX + userId, JSON.stringify(link))
  } catch {
    // Sin espacio o sin acceso: solo se pierde poder retomarlo
  }
}

/** El código pendiente si sigue vigente; si caducó, lo borra. */
export function readPendingTelegramLink(userId: string, now = Date.now()): PendingTelegramLink | null {
  const store = storage()
  if (!store) return null
  try {
    const raw = store.getItem(PREFIX + userId)
    if (!raw) return null
    const data = JSON.parse(raw) as Partial<PendingTelegramLink>
    if (typeof data.code === 'string' && typeof data.expiresAt === 'number' && data.expiresAt > now) {
      return { code: data.code, expiresAt: data.expiresAt }
    }
  } catch {
    // Dato corrupto: se descarta
  }
  clearPendingTelegramLink(userId)
  return null
}

export function clearPendingTelegramLink(userId: string): void {
  try {
    storage()?.removeItem(PREFIX + userId)
  } catch {
    // Nada que limpiar
  }
}
