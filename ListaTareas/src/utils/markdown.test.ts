import { describe, expect, it } from 'vitest'
import { markdownToSafeHtml } from './markdown'

describe('markdownToSafeHtml', () => {
  it('escapa el HTML que venga en el texto', () => {
    const html = markdownToSafeHtml('<img src=x onerror=alert(1)> **hola**')
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img')
    expect(html).toContain('<strong>hola</strong>')
  })

  it('convierte párrafos, encabezados y cursiva', () => {
    expect(markdownToSafeHtml('## Título\n\nUna línea\notra *línea*')).toBe(
      '<h4>Título</h4><p>Una línea<br>otra <em>línea</em></p>'
    )
  })

  it('convierte listas con viñetas y numeradas', () => {
    expect(markdownToSafeHtml('- uno\n- dos')).toBe('<ul><li>uno</li><li>dos</li></ul>')
    expect(markdownToSafeHtml('1. uno\n2) dos')).toBe('<ul><li>uno</li><li>dos</li></ul>')
  })

  it('quita caracteres de control y devuelve vacío sin contenido', () => {
    expect(markdownToSafeHtml('hola\u0007')).toBe('<p>hola</p>')
    expect(markdownToSafeHtml('')).toBe('')
  })
})
