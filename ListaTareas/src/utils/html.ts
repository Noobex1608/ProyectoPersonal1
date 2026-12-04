/**
 * Escapa los caracteres especiales de HTML.
 * Úsalo SIEMPRE sobre texto externo (respuestas de IA, contenido de PDFs,
 * mensajes de error) antes de añadir etiquetas propias e insertarlo con v-html.
 */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
