import { describe, expect, it, vi } from 'vitest'

// El cliente de Supabase no hace falta para construir el informe
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const { buildReport } = await import('./errorReporter')

const env = { version: 'abc1234 · 2026-12-06', path: '/todos', userAgent: 'UA', online: true, standalone: false }

describe('buildReport', () => {
  it('guarda nombre, mensaje, pila y contexto', () => {
    const err = new TypeError("Cannot read properties of undefined (reading 'id')")
    const report = buildReport(err, 'vue:setup function', env)!
    expect(report.message).toBe("TypeError: Cannot read properties of undefined (reading 'id')")
    expect(report.stack).toContain('TypeError')
    expect(report).toMatchObject({ source: 'vue:setup function', url: '/todos', app_version: 'abc1234 · 2026-12-06', online: true })
  })

  it('no guarda fallos de red', () => {
    expect(buildReport(new TypeError('Failed to fetch'), 'promise', env)).toBeNull()
  })

  it('no guarda ruido conocido', () => {
    expect(buildReport('ResizeObserver loop completed with undelivered notifications.', 'window', env)).toBeNull()
    expect(buildReport('Script error.', 'window', env)).toBeNull()
  })

  it('recorta los textos largos a lo que acepta la tabla', () => {
    const report = buildReport('x'.repeat(5000), 'window', { ...env, path: '/' + 'p'.repeat(900) })!
    expect(report.message).toHaveLength(1000)
    expect(report.url).toHaveLength(500)
  })

  it('acepta valores que no son Error', () => {
    expect(buildReport({ code: 42 }, 'promise', env)?.message).toBe('{"code":42}')
  })
})
