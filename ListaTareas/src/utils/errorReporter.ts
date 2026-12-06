import type { App } from 'vue'
import { supabase } from '@/lib/supabase'
import { isNetworkError } from './networkError'

/**
 * Registro de errores: lo que falla en el dispositivo de alguien se guarda en la
 * tabla client_errors (migración 20261206000000) para poder verlo en Supabase.
 *
 * - Errores de Vue, excepciones sin capturar y promesas rechazadas sin catch.
 * - No se registran los fallos de red (sin conexión no es un error de la app),
 *   ni en desarrollo.
 * - Como mucho MAX_PER_PAGE por carga y sin repetir el mismo mensaje.
 * - Solo la ruta, sin la query: puede llevar texto compartido desde otra app.
 * - Sin conexión se guardan en memoria y se mandan al volver la red.
 */

const MAX_PER_PAGE = 10

// Ruido conocido que no es un fallo de la app
const IGNORED = [/ResizeObserver loop/i, /^Script error\.?$/i, /AbortError/i, /The operation was aborted/i]

export interface ErrorReport {
  message: string
  stack: string | null
  source: string
  url: string
  app_version: string
  user_agent: string
  online: boolean
  standalone: boolean
}

const seen = new Set<string>()
const queue: ErrorReport[] = []
let sent = 0
let flushing = false

function messageOf(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`
  if (typeof err === 'string') return err
  try {
    return JSON.stringify(err)
  } catch {
    return String(err)
  }
}

/** El informe que se guarda, o null si no hay que guardarlo. Exportado para los tests. */
export function buildReport(err: unknown, source: string, env: { version: string; path: string; userAgent: string; online: boolean; standalone: boolean }): ErrorReport | null {
  if (isNetworkError(err)) return null
  const message = messageOf(err).slice(0, 1000)
  if (!message || IGNORED.some(pattern => pattern.test(message))) return null
  return {
    message,
    stack: err instanceof Error && err.stack ? err.stack.slice(0, 4000) : null,
    source: source.slice(0, 40),
    url: env.path.slice(0, 500),
    app_version: env.version.slice(0, 80),
    user_agent: env.userAgent.slice(0, 300),
    online: env.online,
    standalone: env.standalone
  }
}

async function flush() {
  if (flushing || !navigator.onLine) return
  flushing = true
  try {
    while (queue.length) {
      const report = queue[0]!
      // client_errors no está en los tipos generados: se escribe sin tipar
      const { error } = await (supabase as unknown as { from: (t: string) => { insert: (r: ErrorReport) => Promise<{ error: unknown }> } })
        .from('client_errors')
        .insert(report)
      if (error && isNetworkError(error)) break
      queue.shift()
    }
  } catch {
    // Si no se puede guardar, no se insiste: no hay que romper nada más
  } finally {
    flushing = false
  }
}

export function reportError(err: unknown, source = 'manual') {
  if (import.meta.env.DEV || sent >= MAX_PER_PAGE) return
  const report = buildReport(err, source, {
    version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'desconocida',
    path: window.location.pathname,
    userAgent: navigator.userAgent,
    online: navigator.onLine,
    standalone: window.matchMedia?.('(display-mode: standalone)').matches ?? false
  })
  if (!report || seen.has(report.message)) return
  seen.add(report.message)
  sent++
  queue.push(report)
  void flush()
}

export function installErrorReporter(app: App) {
  const previous = app.config.errorHandler
  app.config.errorHandler = (err, instance, info) => {
    reportError(err, `vue:${info}`)
    if (previous) previous(err, instance, info)
    else console.error(err)
  }
  window.addEventListener('error', event => reportError(event.error ?? event.message, 'window'))
  window.addEventListener('unhandledrejection', event => reportError(event.reason, 'promise'))
  window.addEventListener('online', () => void flush())
}
