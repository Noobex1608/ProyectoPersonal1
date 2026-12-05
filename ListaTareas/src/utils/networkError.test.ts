import { afterEach, describe, expect, it, vi } from 'vitest'
import { OFFLINE_SAVE_MESSAGE, isNetworkError, saveErrorMessage } from './networkError'

describe('networkError', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reconoce los textos de fallo de red de cada navegador', () => {
    expect(isNetworkError(new TypeError('Failed to fetch'))).toBe(true)
    expect(isNetworkError('TypeError: Failed to fetch')).toBe(true)
    expect(isNetworkError({ message: 'NetworkError when attempting to fetch resource.' })).toBe(true)
    expect(isNetworkError(new TypeError('Load failed'))).toBe(true)
  })

  it('un error de la base de datos no es de red', () => {
    expect(isNetworkError(new Error('duplicate key value violates unique constraint'))).toBe(false)
    expect(isNetworkError(null)).toBe(false)
  })

  it('sin conexión, cualquier fallo se explica como tal', () => {
    vi.stubGlobal('navigator', { onLine: false })
    expect(saveErrorMessage(new Error('lo que sea'), 'No se pudo guardar la tarea')).toBe(OFFLINE_SAVE_MESSAGE)
  })

  it('con conexión usa el mensaje de respaldo, nunca el técnico', () => {
    expect(saveErrorMessage(new Error('JWT expired'), 'No se pudo guardar la tarea')).toBe('No se pudo guardar la tarea')
  })
})
