/**
 * Calendario iCalendar (RFC 5545) con las entregas de un usuario.
 *
 * Sin dependencias de Deno: lo usa la función calendar-feed y lo prueban los
 * tests de Vitest (src/utils/ics.test.ts).
 */

export interface FeedTodo {
  id: string
  title: string
  description: string | null
  due_date: string
  status: string
  priority: string
  updated_at: string | null
  category_name: string | null
}

export interface FeedOptions {
  appUrl: string
  /** Para DTSTAMP; por defecto, ahora. */
  now?: Date
}

/** Las entregas se ven como un bloque de 30 minutos que acaba a la hora límite. */
export const EVENT_MINUTES = 30

const PRIORITY_LABEL: Record<string, string> = {
  urgent: 'Urgente',
  high: 'Alta',
  medium: 'Media',
  low: 'Baja'
}

/** 2026-12-05T23:59:00Z → 20261205T235900Z */
export function icsDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

/** Escapa texto para un valor de propiedad: \ ; , y saltos de línea. */
export function escapeText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

/**
 * Parte las líneas de más de 75 bytes (no caracteres: las tildes y los emojis
 * ocupan más) con CRLF + espacio, sin cortar un carácter por la mitad.
 */
export function foldLine(line: string): string {
  const encoder = new TextEncoder()
  if (encoder.encode(line).length <= 75) return line
  const parts: string[] = []
  let current = ''
  let bytes = 0
  for (const char of line) {
    const size = encoder.encode(char).length
    // La primera línea admite 75 bytes; las siguientes 74 (más el espacio inicial)
    const limit = parts.length === 0 ? 75 : 74
    if (bytes + size > limit) {
      parts.push(current)
      current = ''
      bytes = 0
    }
    current += char
    bytes += size
  }
  parts.push(current)
  return parts.join('\r\n ')
}

function eventLines(todo: FeedTodo, opts: Required<FeedOptions>): string[] {
  const end = new Date(todo.due_date)
  const start = new Date(end.getTime() - EVENT_MINUTES * 60_000)
  const done = todo.status === 'completed'
  const title = `${done ? '✓ ' : ''}${todo.category_name ? `[${todo.category_name}] ` : ''}${todo.title}`

  const details = [`Prioridad: ${PRIORITY_LABEL[todo.priority] ?? todo.priority}`]
  if (done) details.push('Ya está hecha.')
  if (todo.description) details.push('', todo.description.slice(0, 1000))
  details.push('', `Ver en Apunta: ${opts.appUrl}/todos`)

  return [
    'BEGIN:VEVENT',
    `UID:${todo.id}@apunta`,
    `DTSTAMP:${icsDate(opts.now)}`,
    ...(todo.updated_at ? [`LAST-MODIFIED:${icsDate(new Date(todo.updated_at))}`] : []),
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${escapeText(title)}`,
    `DESCRIPTION:${escapeText(details.join('\n'))}`,
    `URL:${opts.appUrl}/todos`,
    'STATUS:CONFIRMED',
    'TRANSP:TRANSPARENT',
    'END:VEVENT'
  ]
}

export function buildCalendar(todos: FeedTodo[], options: FeedOptions): string {
  const opts: Required<FeedOptions> = { now: new Date(), ...options, appUrl: options.appUrl.replace(/\/$/, '') }
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Apunta//Entregas//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Apunta · Entregas',
    'X-WR-CALDESC:Tus entregas de Apunta. Se actualiza solo.',
    // Sugerencia de cada cuánto volver a leerlo (Apple y Outlook la respetan; Google, no)
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...todos.flatMap(todo => eventLines(todo, opts)),
    'END:VCALENDAR'
  ]
  return lines.map(foldLine).join('\r\n') + '\r\n'
}
