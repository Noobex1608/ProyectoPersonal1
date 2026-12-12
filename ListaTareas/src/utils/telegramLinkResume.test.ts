import { describe, it, expect, beforeEach, vi } from 'vitest'
import { savePendingTelegramLink, readPendingTelegramLink, clearPendingTelegramLink } from './telegramLinkResume'

const store = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k)
})

describe('telegramLinkResume', () => {
  beforeEach(() => store.clear())

  it('devuelve el código mientras sigue vigente', () => {
    savePendingTelegramLink('u1', { code: '123456', expiresAt: 2000 })
    expect(readPendingTelegramLink('u1', 1000)).toEqual({ code: '123456', expiresAt: 2000 })
    expect(readPendingTelegramLink('u2', 1000)).toBeNull()
  })

  it('descarta y borra el código caducado', () => {
    savePendingTelegramLink('u1', { code: '123456', expiresAt: 2000 })
    expect(readPendingTelegramLink('u1', 2000)).toBeNull()
    expect(store.size).toBe(0)
  })

  it('descarta datos corruptos y permite borrar', () => {
    store.set('apunta:telegram-link:u1', '{no json')
    expect(readPendingTelegramLink('u1', 0)).toBeNull()
    savePendingTelegramLink('u1', { code: '1', expiresAt: 9 })
    clearPendingTelegramLink('u1')
    expect(store.size).toBe(0)
  })

  it('la clave incluye el usuario para que se borre al cerrar sesión', () => {
    savePendingTelegramLink('abc', { code: '1', expiresAt: 9 })
    const [key] = [...store.keys()]
    expect(key!.startsWith('apunta:') && key!.includes('abc')).toBe(true)
  })
})
