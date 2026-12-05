/**
 * Divide un texto largo en fragmentos para generar embeddings (RAG).
 *
 * Cada fragmento mide como mucho `chunkSize` caracteres y, si es posible, se corta
 * en un final de frase o de línea situado en su segunda mitad. Los fragmentos
 * consecutivos comparten `overlap` caracteres para no perder el contexto en el corte.
 * Se descartan los fragmentos de 50 caracteres o menos (índices, números de página…).
 */
export function splitTextIntoChunks(text: string, chunkSize = 1000, overlap = 200): string[] {
  if (chunkSize <= 0) throw new Error('chunkSize debe ser mayor que 0')
  // Con un solapamiento de media ventana o más el avance sería mínimo
  const safeOverlap = Math.max(0, Math.min(overlap, Math.floor(chunkSize / 2) - 1))

  const chunks: string[] = []
  let start = 0

  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length)

    if (end === text.length) {
      chunks.push(text.slice(start).trim())
      break
    }

    // Posición (relativa a la ventana) del último final de frase o de línea
    const window = text.slice(start, end)
    const cut = Math.max(window.lastIndexOf('. '), window.lastIndexOf('\n'))
    const next = cut > chunkSize / 2 ? start + cut + 1 : end

    chunks.push(text.slice(start, next).trim())
    // Retroceder para solapar, pero avanzando siempre al menos un carácter
    start = Math.max(next - safeOverlap, start + 1)
  }

  return chunks.filter(c => c.length > 50)
}

/** Dominio de una URL para mostrarla corta; si no es una URL válida, la devuelve tal cual. */
export function urlHost(url: string | null): string {
  if (!url) return ''
  try {
    return new URL(url).host
  } catch {
    return url
  }
}
