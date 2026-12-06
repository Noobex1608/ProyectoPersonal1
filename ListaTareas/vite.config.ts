/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'
import { execSync } from 'node:child_process'

// Versión visible en el perfil: sirve para saber si un teléfono ya tiene lo último
// o sigue con la copia guardada por el service worker
function appVersion() {
  let commit = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7)
  if (!commit) {
    try {
      commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
    } catch {
      commit = 'local'
    }
  }
  const date = new Date().toISOString().slice(0, 16).replace('T', ' ')
  return `${commit} · ${date} UTC`
}

// Lo último que viste sigue ahí sin conexión. auth.ts la borra al cerrar sesión.
const SUPABASE_DATA_CACHE = 'supabase-data'

// Trozos grandes del modo Estudio que no hace falta descargar al instalar
const HEAVY_CHUNKS = [
  '**/pdf*',
  '**/cytoscape*',
  '**/katex*',
  '**/treemap*',
  '**/*Diagram*',
  '**/*diagram*',
  '**/cose-bilkent*',
  '**/mermaid*',
  '**/StudyModeView*'
]

// https://vite.dev/config/
export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion())
  },
  plugins: [
    vue(),
    VitePWA({
      // La versión nueva espera a que el usuario pulse «Actualizar» (UpdatePrompt.vue):
      // recargar sola podría borrar lo que está escribiendo. El registro lo hace ese componente
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Apunta',
        short_name: 'Apunta',
        description: 'Tareas, estudio y gastos de la universidad en un solo sitio.',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#F06543',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        // Al mantener pulsado el icono (Android) o con clic derecho (escritorio)
        shortcuts: [
          {
            name: 'Nueva tarea',
            short_name: 'Nueva tarea',
            url: '/todos?new=1',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }]
          },
          {
            name: 'Apuntar gasto',
            short_name: 'Apuntar gasto',
            url: '/expenses?new=1',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }]
          }
        ],
        // «Compartir → Apunta» desde otra app: abre una tarea nueva ya rellenada (TodosView)
        share_target: {
          action: '/todos',
          method: 'GET',
          params: { title: 'title', text: 'text', url: 'url' }
        }
      },
      workbox: {
        // Se precachea la app; las librerías pesadas que solo usa Estudio (pdf.js,
        // Mermaid, KaTeX) se guardan la primera vez que se abren, con la regla de abajo
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2}'],
        globIgnores: HEAVY_CHUNKS,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Los assets llevan hash en el nombre: si ya está guardado, no cambia
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/assets/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'lazy-assets',
              expiration: { maxEntries: 120, maxAgeSeconds: 60 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] }
            }
          },
          {
            // Solo lecturas de la API REST; auth, funciones y escrituras van siempre a la red
            urlPattern: ({ url, request }) =>
              url.hostname.endsWith('.supabase.co') && url.pathname.startsWith('/rest/v1/') && request.method === 'GET',
            handler: 'NetworkFirst',
            options: {
              cacheName: SUPABASE_DATA_CACHE,
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 200, maxAgeSeconds: 7 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] }
            }
          }
        ]
      }
    })
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Fechas y husos fijos para que los tests den lo mismo en cualquier máquina
    env: { TZ: 'America/Guayaquil' }
  }
})
