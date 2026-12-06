import { describe, expect, it } from 'vitest'
import { readPreference, resolveTheme, THEME_KEY } from './useTheme'

const storage = (value: string | null) => ({ getItem: (key: string) => (key === THEME_KEY ? value : null) })

describe('readPreference', () => {
  it('lo guardado si es válido', () => {
    expect(readPreference(storage('dark'))).toBe('dark')
    expect(readPreference(storage('light'))).toBe('light')
  })

  it('automático si no hay nada, es otra cosa o el almacenamiento falla', () => {
    expect(readPreference(storage(null))).toBe('auto')
    expect(readPreference(storage('sepia'))).toBe('auto')
    expect(readPreference({ getItem: () => { throw new Error('bloqueado') } })).toBe('auto')
    expect(readPreference(undefined)).toBe('auto')
  })
})

describe('resolveTheme', () => {
  it('automático sigue al sistema', () => {
    expect(resolveTheme('auto', true)).toBe('dark')
    expect(resolveTheme('auto', false)).toBe('light')
  })

  it('lo elegido gana al sistema', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
})
