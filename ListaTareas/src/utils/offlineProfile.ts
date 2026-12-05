import type { Profile } from '@/interfaces'
import { defaultStorage, requestPersistentStorage } from './outbox'

/**
 * El perfil sin conexión: una copia del último perfil cargado (para que nombre y
 * presupuesto sigan ahí al abrir la app sin red) y los cambios pendientes de subir,
 * juntos en un solo parche porque el perfil es una sola fila.
 */

const cacheKey = (userId: string) => `apunta:profile:${userId}`
const pendingKey = (userId: string) => `apunta:outbox-profile:${userId}`

function read<T>(key: string, storage = defaultStorage()): T | null {
  if (!storage) return null
  try {
    const value = JSON.parse(storage.getItem(key) ?? 'null')
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as T) : null
  } catch {
    return null
  }
}

function write(key: string, value: object | null, storage = defaultStorage()) {
  if (!storage) return
  if (!value || Object.keys(value).length === 0) storage.removeItem(key)
  else storage.setItem(key, JSON.stringify(value))
}

export function loadCachedProfile(userId: string, storage = defaultStorage()): Profile | null {
  return read<Profile>(cacheKey(userId), storage)
}

export function saveCachedProfile(userId: string, profile: Profile | null, storage = defaultStorage()) {
  write(cacheKey(userId), profile, storage)
}

export function loadPendingProfile(userId: string, storage = defaultStorage()): Partial<Profile> | null {
  return read<Partial<Profile>>(pendingKey(userId), storage)
}

export function savePendingProfile(userId: string, patch: Partial<Profile> | null, storage = defaultStorage()) {
  write(pendingKey(userId), patch, storage)
  if (patch && Object.keys(patch).length > 0 && storage === defaultStorage()) requestPersistentStorage()
}

/** El perfil que se muestra: el guardado con los cambios pendientes encima. */
export function withPending(profile: Profile | null, pending: Partial<Profile> | null): Profile | null {
  if (!profile) return null
  return pending ? { ...profile, ...pending } : profile
}
