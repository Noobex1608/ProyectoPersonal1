import { describe, expect, it } from 'vitest'
import { cleanTotpCode, needsSecondFactor, tokenAal } from './mfa'

const jwt = (payload: object) =>
  `${btoa('{"alg":"HS256"}')}.${btoa(JSON.stringify(payload)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.firma`

describe('tokenAal', () => {
  it('lee el nivel del token', () => {
    expect(tokenAal(jwt({ aal: 'aal2' }))).toBe('aal2')
  })

  it('aal1 si no viene o el token no se puede leer', () => {
    expect(tokenAal(jwt({ sub: 'x' }))).toBe('aal1')
    expect(tokenAal('basura')).toBe('aal1')
  })
})

describe('needsSecondFactor', () => {
  const verified = { factors: [{ status: 'verified' }] }

  it('sin sesión o sin factor verificado, no', () => {
    expect(needsSecondFactor(null)).toBe(false)
    expect(needsSecondFactor({ access_token: jwt({ aal: 'aal1' }), user: { factors: [{ status: 'unverified' }] } })).toBe(false)
    expect(needsSecondFactor({ access_token: jwt({ aal: 'aal1' }), user: {} })).toBe(false)
  })

  it('con factor y solo la contraseña, sí', () => {
    expect(needsSecondFactor({ access_token: jwt({ aal: 'aal1' }), user: verified })).toBe(true)
  })

  it('con factor y el código ya puesto, no', () => {
    expect(needsSecondFactor({ access_token: jwt({ aal: 'aal2' }), user: verified })).toBe(false)
  })
})

describe('cleanTotpCode', () => {
  it('deja solo seis cifras', () => {
    expect(cleanTotpCode(' 123 456 ')).toBe('123456')
    expect(cleanTotpCode('12345678')).toBe('123456')
  })
})
