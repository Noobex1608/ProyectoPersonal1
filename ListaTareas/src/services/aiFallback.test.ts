import { describe, expect, it, vi } from 'vitest'

// aiProxy importa el cliente de Supabase; aquí no hace falta
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const { withFallback } = await import('./aiFallback')
const { AIDailyLimitError } = await import('./aiProxy')

vi.spyOn(console, 'warn').mockImplementation(() => {})
vi.spyOn(console, 'error').mockImplementation(() => {})

describe('withFallback', () => {
  it('usa la principal si funciona', async () => {
    const fallback = vi.fn()
    await expect(withFallback(async () => 'gemini', fallback, 'probar')).resolves.toBe('gemini')
    expect(fallback).not.toHaveBeenCalled()
  })

  it('usa el respaldo si la principal falla', async () => {
    const result = await withFallback(
      async () => { throw new Error('Gemini caído') },
      async () => 'groq',
      'probar'
    )
    expect(result).toBe('groq')
  })

  it('no intenta el respaldo si se llegó al límite diario', async () => {
    const fallback = vi.fn()
    const limit = new AIDailyLimitError('Límite diario', { code: 'daily_limit' })
    await expect(withFallback(async () => { throw limit }, fallback, 'probar')).rejects.toBe(limit)
    expect(fallback).not.toHaveBeenCalled()
  })

  it('si fallan las dos, lanza el error de la principal', async () => {
    const primary = new Error('Gemini: cuota agotada')
    await expect(withFallback(
      async () => { throw primary },
      async () => { throw new Error('Groq caído') },
      'probar'
    )).rejects.toBe(primary)
  })

  it('si el respaldo llega al límite diario, lanza ese aviso', async () => {
    const limit = new AIDailyLimitError('Límite diario', { code: 'daily_limit' })
    await expect(withFallback(
      async () => { throw new Error('Gemini caído') },
      async () => { throw limit },
      'probar'
    )).rejects.toBe(limit)
  })
})
