import { describe, expect, it } from 'vitest'
import { splitTextIntoChunks, urlHost } from './text'

/** Frases numeradas de ~60 caracteres para poder rastrear cortes y solapes. */
function sentences(count: number): string {
  return Array.from({ length: count }, (_, i) => `Esta es la frase número ${String(i).padStart(3, '0')} del documento de prueba.`).join(' ')
}

describe('splitTextIntoChunks', () => {
  it('devuelve un único fragmento si el texto cabe entero', () => {
    const text = sentences(5)
    expect(splitTextIntoChunks(text, 1000, 200)).toEqual([text])
  })

  it('descarta textos demasiado cortos', () => {
    expect(splitTextIntoChunks('Hola.', 1000, 200)).toEqual([])
    expect(splitTextIntoChunks('', 1000, 200)).toEqual([])
  })

  it('ningún fragmento supera chunkSize', () => {
    const chunks = splitTextIntoChunks(sentences(200), 1000, 200)
    expect(chunks.length).toBeGreaterThan(5)
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(1000)
  })

  it('corta en final de frase también después del primer fragmento', () => {
    const chunks = splitTextIntoChunks(sentences(200), 1000, 200)
    // Todos menos el último terminan en punto: nunca se corta a mitad de frase
    for (const chunk of chunks.slice(0, -1)) expect(chunk.endsWith('.')).toBe(true)
  })

  it('los fragmentos consecutivos se solapan', () => {
    const chunks = splitTextIntoChunks(sentences(200), 1000, 200)
    for (let i = 1; i < chunks.length; i++) {
      // El final del fragmento anterior reaparece al principio del siguiente
      const tail = chunks[i - 1]!.slice(-100)
      expect(chunks[i]).toContain(tail.slice(tail.indexOf('Esta')))
    }
  })

  it('no pierde contenido: cada frase aparece en algún fragmento', () => {
    const chunks = splitTextIntoChunks(sentences(120), 1000, 200)
    const all = chunks.join('\n')
    for (let i = 0; i < 120; i++) expect(all).toContain(`número ${String(i).padStart(3, '0')}`)
  })

  it('sin finales de frase corta en el tamaño exacto y sigue avanzando', () => {
    const text = 'a'.repeat(2500)
    const chunks = splitTextIntoChunks(text, 1000, 200)
    expect(chunks[0]).toHaveLength(1000)
    expect(chunks.length).toBe(3)
  })

  it('termina aunque el solapamiento sea mayor que el fragmento', () => {
    const chunks = splitTextIntoChunks(sentences(50), 200, 5000)
    expect(chunks.length).toBeGreaterThan(0)
  })
})

describe('urlHost', () => {
  it('devuelve el dominio, o el texto si no es una URL', () => {
    expect(urlHost('https://campus.uni.edu/calendar/export.php?x=1')).toBe('campus.uni.edu')
    expect(urlHost('no es url')).toBe('no es url')
    expect(urlHost(null)).toBe('')
  })
})
