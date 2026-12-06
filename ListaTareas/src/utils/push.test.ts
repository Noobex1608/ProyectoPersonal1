import { describe, expect, it } from 'vitest'
import { base64UrlToBytes, pushSupport, subscriptionRow, VAPID_PUBLIC_KEY } from './push'

const env = {
  userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/131',
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  standalone: false
}

describe('base64UrlToBytes', () => {
  it('la clave pública VAPID son 65 bytes de un punto P-256 sin comprimir', () => {
    const bytes = base64UrlToBytes(VAPID_PUBLIC_KEY)
    expect(bytes).toHaveLength(65)
    expect(bytes[0]).toBe(0x04)
  })

  it('decodifica base64url sin relleno', () => {
    expect(Array.from(base64UrlToBytes('_-8'))).toEqual([0xff, 0xef])
  })
})

describe('pushSupport', () => {
  it('Android y escritorio con las APIs', () => {
    expect(pushSupport(env)).toBe('supported')
  })

  it('iPhone en Safari sin instalar: hay que instalarla', () => {
    expect(pushSupport({ ...env, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', hasPushManager: false, hasNotification: false })).toBe('ios-install')
  })

  it('iPhone instalada en una versión sin push: no se puede', () => {
    expect(pushSupport({ ...env, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0)', hasPushManager: false, standalone: true })).toBe('unsupported')
  })

  it('navegador sin push', () => {
    expect(pushSupport({ ...env, hasPushManager: false })).toBe('unsupported')
  })
})

describe('subscriptionRow', () => {
  it('saca el endpoint y las claves', () => {
    expect(subscriptionRow({ endpoint: 'https://push.test/abc', keys: { p256dh: 'P', auth: 'A' } }, 'UA')).toEqual({
      endpoint: 'https://push.test/abc', p256dh: 'P', auth: 'A', user_agent: 'UA'
    })
  })

  it('falla si faltan las claves', () => {
    expect(() => subscriptionRow({ endpoint: 'https://push.test/abc' }, 'UA')).toThrow()
  })
})
