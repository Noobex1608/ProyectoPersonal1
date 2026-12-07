import { afterEach, describe, expect, it, vi } from 'vitest'
import { extendSessionForOffline, offlineAwareStorage } from './offlineSession'

const NOW = Date.UTC(2026, 11, 7, 12, 0, 0)
const nowSeconds = NOW / 1000

function memoryStorage(initial: Record<string, string>): Storage {
  const data = new Map(Object.entries(initial))
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k)
  }
}

const expired = JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_at: nowSeconds - 3 * 3600, user: { id: 'u1' } })

describe('offlineSession', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('aplaza la caducidad de una sesión vencida y conserva el resto', () => {
    const session = JSON.parse(extendSessionForOffline(expired, NOW))
    expect(session.expires_at).toBe(nowSeconds + 3600)
    expect(session.refresh_token).toBe('r')
    expect(session.user.id).toBe('u1')
  })

  it('una sesión todavía vigente no se toca', () => {
    const fresh = JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_at: nowSeconds + 2 * 3600 })
    expect(extendSessionForOffline(fresh, NOW)).toBe(fresh)
  })

  it('lo que no es una sesión se devuelve igual', () => {
    expect(extendSessionForOffline('no es json', NOW)).toBe('no es json')
    expect(extendSessionForOffline('null', NOW)).toBe('null')
    expect(extendSessionForOffline(JSON.stringify({ expires_at: 1 }), NOW)).toBe(JSON.stringify({ expires_at: 1 }))
  })

  it('sin red presenta la sesión como vigente, pero no cambia lo guardado', () => {
    vi.stubGlobal('navigator', { onLine: false })
    const backing = memoryStorage({ 'sb-x-auth-token': expired })
    const storage = offlineAwareStorage(backing)
    expect(JSON.parse(storage.getItem('sb-x-auth-token')!).expires_at).toBeGreaterThan(Date.now() / 1000)
    expect(backing.getItem('sb-x-auth-token')).toBe(expired)
  })

  it('con red devuelve la sesión tal cual para que supabase-js la renueve', () => {
    vi.stubGlobal('navigator', { onLine: true })
    const storage = offlineAwareStorage(memoryStorage({ 'sb-x-auth-token': expired }))
    expect(storage.getItem('sb-x-auth-token')).toBe(expired)
  })

  it('las otras claves de Supabase no se tocan', () => {
    vi.stubGlobal('navigator', { onLine: false })
    const storage = offlineAwareStorage(memoryStorage({ 'sb-x-auth-token-code-verifier': expired }))
    expect(storage.getItem('sb-x-auth-token-code-verifier')).toBe(expired)
  })
})
