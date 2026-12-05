import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const { AIDailyLimitError, AIProxyError } = await import('./aiProxy')
const { classifyAIError, describeAIError, isDailyLimit } = await import('./aiErrors')

const FALLBACK = 'No se pudo generar el resumen'

describe('classifyAIError', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('límite diario: ámbar y sin reintentar', () => {
    const info = classifyAIError(new AIDailyLimitError('Llegaste al límite', {}), FALLBACK)
    expect(info).toMatchObject({ kind: 'limit', title: 'Llegaste al límite diario de IA', retryable: false })
  })

  it('usa el status y no el texto: 429 del proveedor es saturación', () => {
    expect(classifyAIError(new AIProxyError('Resource exhausted', 429, null), FALLBACK)).toMatchObject({
      kind: 'busy',
      retryable: true,
    })
    // Un mensaje que menciona 429 pero con otro status no se confunde
    expect(classifyAIError(new AIProxyError('Error 429 en el texto', 400, null), FALLBACK).kind).toBe('other')
  })

  it('5xx es saturación y 401/403 sesión caducada', () => {
    expect(classifyAIError(new AIProxyError('boom', 503, null), FALLBACK).kind).toBe('busy')
    expect(classifyAIError(new AIProxyError('no', 401, null), FALLBACK)).toMatchObject({ kind: 'auth', retryable: false })
    expect(classifyAIError(new AIProxyError('no', 403, null), FALLBACK).kind).toBe('auth')
  })

  it('encuentra el error original en `cause` (como lo envuelve gemini.ts)', () => {
    const wrapped = Object.assign(new Error('No se pudo obtener explicación del tema'), {
      cause: new AIDailyLimitError('límite', {}),
    })
    expect(classifyAIError(wrapped, FALLBACK).kind).toBe('limit')
    expect(isDailyLimit(wrapped)).toBe(true)
  })

  it('sin conexión', () => {
    vi.stubGlobal('navigator', { onLine: false })
    expect(classifyAIError(new Error('x'), FALLBACK).kind).toBe('offline')
  })

  it('cualquier otro error usa el mensaje de respaldo', () => {
    expect(classifyAIError(new Error('JSON raro'), FALLBACK)).toMatchObject({ kind: 'other', title: FALLBACK, retryable: true })
    expect(describeAIError('algo', FALLBACK)).toBe(`${FALLBACK}. Inténtalo de nuevo en un momento.`)
  })
})
