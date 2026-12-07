import { format } from 'date-fns'
import { es } from 'date-fns/locale'

/**
 * Recordatorios elegidos para una tarea (todos.reminders). Los manda el servidor
 * (Edge Function task-reminders) como notificación push y por Telegram.
 *
 * - { before: minutos }: antes de la fecha límite; si la fecha cambia, el aviso la sigue
 * - { at: ISO }: a una hora exacta, haya o no fecha límite
 *
 * La base de datos admite como mucho 5 por tarea y hasta 30 días antes (valid_todo_reminders).
 */
export type TodoReminder = { before: number } | { at: string }

export const MAX_REMINDERS = 5
const MAX_BEFORE_MINUTES = 30 * 24 * 60

export const REMINDER_PRESETS: ReadonlyArray<{ before: number; label: string }> = [
  { before: 0, label: 'A la hora de entrega' },
  { before: 60, label: '1 hora antes' },
  { before: 180, label: '3 horas antes' },
  { before: 1440, label: '1 día antes' },
  { before: 2880, label: '2 días antes' },
  { before: 10080, label: '1 semana antes' }
]

/** Lo guardado en la tarea, quedándose solo con lo que tiene forma de recordatorio. */
export function parseReminders(value: unknown): TodoReminder[] {
  if (!Array.isArray(value)) return []
  const out: TodoReminder[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const before = (item as { before?: unknown }).before
    const at = (item as { at?: unknown }).at
    if (typeof before === 'number' && Number.isInteger(before) && before >= 0 && before <= MAX_BEFORE_MINUTES) {
      out.push({ before })
    } else if (typeof at === 'string' && !Number.isNaN(Date.parse(at))) {
      out.push({ at: new Date(at).toISOString() })
    }
  }
  return out.slice(0, MAX_REMINDERS)
}

export function isRelative(reminder: TodoReminder): reminder is { before: number } {
  return 'before' in reminder
}

export function sameReminder(a: TodoReminder, b: TodoReminder): boolean {
  if (isRelative(a) && isRelative(b)) return a.before === b.before
  if (!isRelative(a) && !isRelative(b)) return Date.parse(a.at) === Date.parse(b.at)
  return false
}

/** Añade sin repetir y sin pasar del máximo. Devuelve la lista tal cual si no cabe. */
export function addReminder(list: TodoReminder[], reminder: TodoReminder): TodoReminder[] {
  if (list.length >= MAX_REMINDERS || list.some(r => sameReminder(r, reminder))) return list
  return [...list, reminder]
}

/** Cuándo suena (null si es relativo y la tarea no tiene fecha límite). */
export function reminderTime(reminder: TodoReminder, dueDate: string | null): Date | null {
  if (!isRelative(reminder)) return new Date(reminder.at)
  if (!dueDate) return null
  return new Date(Date.parse(dueDate) - reminder.before * 60_000)
}

function beforeLabel(minutes: number): string {
  const preset = REMINDER_PRESETS.find(p => p.before === minutes)
  if (preset) return preset.label
  if (minutes % 1440 === 0) return `${minutes / 1440} días antes`
  if (minutes % 60 === 0) return `${minutes / 60} horas antes`
  return `${minutes} min antes`
}

/** «1 día antes» o «mar 8 dic, 13:00». */
export function reminderLabel(reminder: TodoReminder): string {
  if (isRelative(reminder)) return beforeLabel(reminder.before)
  return format(new Date(reminder.at), "EEE d MMM, HH:mm", { locale: es })
}

/** Ordenados por cuándo suenan; los que no pueden sonar, al final. */
export function sortReminders(list: TodoReminder[], dueDate: string | null): TodoReminder[] {
  const key = (r: TodoReminder) => reminderTime(r, dueDate)?.getTime() ?? Number.POSITIVE_INFINITY
  return [...list].sort((a, b) => key(a) - key(b))
}

/** El próximo aviso que todavía va a sonar, para mostrarlo en la lista de tareas. */
export function nextReminderTime(value: unknown, dueDate: string | null, now: Date = new Date()): Date | null {
  let next: Date | null = null
  for (const reminder of parseReminders(value)) {
    const at = reminderTime(reminder, dueDate)
    if (at && at.getTime() > now.getTime() && (!next || at < next)) next = at
  }
  return next
}

/** Avisos que ya no van a sonar: relativos sin fecha límite o con la hora ya pasada. */
export function silentReminders(list: TodoReminder[], dueDate: string | null, now: Date = new Date()): TodoReminder[] {
  return list.filter(r => {
    const at = reminderTime(r, dueDate)
    return !at || at.getTime() <= now.getTime()
  })
}
