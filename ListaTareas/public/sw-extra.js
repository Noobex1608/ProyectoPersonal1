/*
 * Código propio del service worker. Workbox lo carga al principio de sw.js
 * (vite.config.ts → workbox.importScripts), antes de sus rutas.
 *
 * 1. «Compartir → Apunta»: Android manda lo compartido por POST a /share-target.
 *    Un PDF se guarda en la caché «apunta-shared» y se abre Estudio para leerlo
 *    (utils/sharedFile.ts); un texto o un enlace abre una tarea nueva rellenada.
 * 2. Tocar una notificación (fin del Pomodoro) vuelve a la app.
 */

const SHARED_CACHE = 'apunta-shared'
const SHARED_PDF = '/shared/pdf'

function isPdf(file) {
  return file && typeof file !== 'string' && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name || ''))
}

async function handleShare(request) {
  try {
    const data = await request.formData()
    const pdf = data.getAll('pdf').find(isPdf)
    if (pdf) {
      const cache = await caches.open(SHARED_CACHE)
      await cache.put(
        SHARED_PDF,
        new Response(pdf, {
          headers: {
            'content-type': 'application/pdf',
            'x-file-name': encodeURIComponent(pdf.name || 'documento.pdf')
          }
        })
      )
      return Response.redirect('/study-mode?shared=pdf', 303)
    }

    const params = new URLSearchParams()
    for (const key of ['title', 'text', 'url']) {
      const value = data.get(key)
      if (typeof value === 'string' && value.trim()) params.set(key, value)
    }
    return Response.redirect(params.size ? `/todos?${params}` : '/todos?new=1', 303)
  } catch {
    return Response.redirect('/todos?new=1', 303)
  }
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method === 'POST' && url.origin === self.location.origin && url.pathname === '/share-target') {
    event.respondWith(handleShare(event.request))
  }
})

// Avisos push del servidor (telegram-reminders): { title, body, url, tag }
self.addEventListener('push', event => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Apunta', {
      body: data.body || '',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      // El mismo aviso no se repite: lo reemplaza
      tag: data.tag || undefined,
      data: { url: data.url || '/todos' }
    })
  )
})

// Al tocar una notificación: a la página que indica, en la ventana abierta si la hay
self.addEventListener('notificationclick', event => {
  event.notification.close()
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin)
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
      const open = windows.find(w => new URL(w.url).origin === self.location.origin)
      if (!open) return self.clients.openWindow(target.href)
      return open.focus().then(client => (client && target.pathname !== '/' && 'navigate' in client ? client.navigate(target.href) : client))
    })
  )
})
