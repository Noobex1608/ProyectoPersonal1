/**
 * El PDF compartido hacia Apunta desde otra app. El service worker
 * (public/sw-extra.js) lo deja en esta caché y abre /study-mode?shared=pdf;
 * aquí se recoge una sola vez y se borra.
 */

const SHARED_CACHE = 'apunta-shared'
const SHARED_PDF = '/shared/pdf'

export async function takeSharedPdf(): Promise<File | null> {
  if (typeof caches === 'undefined') return null
  try {
    const cache = await caches.open(SHARED_CACHE)
    const response = await cache.match(SHARED_PDF)
    if (!response) return null
    const blob = await response.blob()
    const name = decodeURIComponent(response.headers.get('x-file-name') ?? 'documento.pdf')
    await cache.delete(SHARED_PDF)
    return new File([blob], name, { type: 'application/pdf' })
  } catch {
    return null
  }
}
