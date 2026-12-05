import { escapeHtml } from './html'

/**
 * Markdown básico (párrafos, encabezados, listas, negrita y cursiva) a HTML
 * seguro para `v-html`: primero se escapa todo y luego solo se añaden
 * etiquetas conocidas.
 */
export function markdownToSafeHtml(content: string): string {
  if (!content) return ''
  const text = escapeHtml(content)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()

  const inline = (s: string) =>
    s.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\*(.*?)\*/g, '<em>$1</em>')

  let html = ''
  for (const block of text.split(/\n\n+/)) {
    const para = block.trim()
    if (!para) continue
    const heading = para.match(/^(#{1,6})\s+(.+)$/)
    if (heading && heading[2]) {
      html += `<h4>${inline(heading[2])}</h4>`
      continue
    }
    if (/^[-•*]\s/.test(para) || /^\d+[.)]\s/.test(para)) {
      html += '<ul>'
      for (const line of para.split('\n')) {
        const item = line.replace(/^[-•*]\s+/, '').replace(/^\d+[.)]\s+/, '').trim()
        if (item) html += `<li>${inline(item)}</li>`
      }
      html += '</ul>'
      continue
    }
    html += `<p>${inline(para).replace(/\n/g, '<br>')}</p>`
  }
  return html
}
