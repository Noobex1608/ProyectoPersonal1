import { differenceInCalendarDays } from 'date-fns'

/** Utilidades de la app instalada: contador del icono, compartir hacia Apunta y redirecciones. */

interface DueTodo {
  due_date: string | null
  status: string
}

/** Tareas sin terminar que vencen hoy o ya están atrasadas: el número del icono. */
export function badgeCount(todos: DueTodo[], now: Date = new Date()): number {
  return todos.filter(
    t => t.status !== 'completed' && t.due_date && differenceInCalendarDays(new Date(t.due_date), now) <= 0
  ).length
}

export interface SharedContent {
  title?: string | null
  text?: string | null
  url?: string | null
}

const MAX_TITLE = 120

/**
 * Convierte lo compartido desde otra app en el título y la descripción de una
 * tarea. Muchas apps mandan todo en «text» (con el enlace al final) y sin título,
 * así que el título sale de la primera línea.
 */
export function sharedToTodo(shared: SharedContent): { title: string; description: string | null } | null {
  const title = shared.title?.trim() ?? ''
  const text = shared.text?.trim() ?? ''
  const url = shared.url?.trim() ?? ''
  if (!title && !text && !url) return null

  let heading = title
  let body = text
  if (!heading) {
    const [first = '', ...rest] = text.split(/\r?\n/)
    heading = first.trim()
    body = rest.join('\n').trim()
  }
  if (!heading) heading = url

  if (heading.length > MAX_TITLE) {
    // El título largo se corta y entero va a la descripción
    body = [heading, body].filter(Boolean).join('\n')
    heading = `${heading.slice(0, MAX_TITLE - 1).trimEnd()}…`
  }

  const parts = [body]
  if (url && !heading.includes(url) && !body.includes(url)) parts.push(url)
  const description = parts.filter(Boolean).join('\n\n')
  return { title: heading, description: description || null }
}

/** Solo rutas internas de la app: evita que ?redirect= lleve a otro sitio. */
export function safeRedirect(value: unknown, fallback = '/'): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return fallback
  }
  return value
}
