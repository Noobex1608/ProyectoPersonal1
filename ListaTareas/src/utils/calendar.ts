import { addDays, endOfMonth, format, isSameDay, isSameMonth, startOfMonth, startOfWeek } from 'date-fns'
import { byDueThenPriority, type GroupableTodo } from './todoGroups'

/**
 * La cuadrícula del mes de la vista calendario de tareas: semanas de lunes a
 * domingo con las entregas pendientes de cada día y cuánta carga tiene cada día
 * y cada semana. Función pura (recibe `now`).
 */

/** Con tantas entregas un día ya está cargado (igual que el detector de sobrecarga). */
export const BUSY_DAY = 3
/** Y una semana con tantas, también. */
export const BUSY_WEEK = 5

export type DayLoad = 'none' | 'light' | 'medium' | 'busy'

export interface CalendarDay<T> {
  key: string
  date: Date
  inMonth: boolean
  isToday: boolean
  isPast: boolean
  items: T[]
  load: DayLoad
}

export interface CalendarWeek<T> {
  key: string
  days: CalendarDay<T>[]
  count: number
  busy: boolean
}

function dayLoad(n: number): DayLoad {
  if (n === 0) return 'none'
  if (n >= BUSY_DAY) return 'busy'
  return n === 1 ? 'light' : 'medium'
}

const isOpen = (t: { status: string }) => t.status === 'pending' || t.status === 'in_progress'

export function buildMonth<T extends GroupableTodo & { status: string }>(month: Date, todos: T[], now: Date = new Date()): CalendarWeek<T>[] {
  const byDay = new Map<string, T[]>()
  for (const todo of todos) {
    if (!todo.due_date || !isOpen(todo)) continue
    const key = format(new Date(todo.due_date), 'yyyy-MM-dd')
    const list = byDay.get(key)
    if (list) list.push(todo)
    else byDay.set(key, [todo])
  }

  const first = startOfWeek(startOfMonth(month), { weekStartsOn: 1 })
  const last = endOfMonth(month)
  const today = format(now, 'yyyy-MM-dd')
  const weeks: CalendarWeek<T>[] = []

  for (let cursor = first; cursor <= last; cursor = addDays(cursor, 7)) {
    const days: CalendarDay<T>[] = []
    for (let i = 0; i < 7; i++) {
      const date = addDays(cursor, i)
      const key = format(date, 'yyyy-MM-dd')
      const items = [...(byDay.get(key) ?? [])].sort(byDueThenPriority)
      days.push({
        key,
        date,
        inMonth: isSameMonth(date, month),
        isToday: isSameDay(date, now),
        isPast: key < today,
        items,
        load: dayLoad(items.length)
      })
    }
    const count = days.reduce((n, d) => n + d.items.length, 0)
    weeks.push({ key: days[0]!.key, days, count, busy: count >= BUSY_WEEK })
  }
  return weeks
}
