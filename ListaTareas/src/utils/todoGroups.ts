import { addDays, differenceInCalendarDays, format } from 'date-fns'
import { es } from 'date-fns/locale'
import type { Priority } from '@/interfaces'

/**
 * Orden, búsqueda y agrupación de tareas por fecha de entrega. Funciones puras
 * (reciben `now`) que usan la lista de tareas y la mesa de estudio.
 */

/** Lo mínimo que necesitan estas funciones de una tarea. */
export interface GroupableTodo {
  title: string
  description?: string | null
  due_date: string | null
  priority: Priority
  completed_at?: string | null
  updated_at: string
  category?: { name: string } | null
  tags?: Array<{ name: string }> | null
}

export type GroupTone = 'overdue' | 'today' | 'soon' | 'later' | 'none' | 'done'

export interface TodoGroup<T> {
  key: string
  label: string
  sublabel?: string
  tone: GroupTone
  order: number
  items: T[]
}

const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, medium: 2, low: 3 }

/** Primero lo que vence antes (sin fecha al final); a igual fecha, más prioridad primero. */
export function byDueThenPriority(a: GroupableTodo, b: GroupableTodo): number {
  const da = a.due_date ? new Date(a.due_date).getTime() : Infinity
  const db = b.due_date ? new Date(b.due_date).getTime() : Infinity
  if (da !== db) return da - db
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
}

/** Busca en título, descripción, categoría y etiquetas, sin distinguir mayúsculas. */
export function searchTodos<T extends GroupableTodo>(list: T[], query: string): T[] {
  const q = query.trim().toLowerCase()
  if (!q) return list
  return list.filter(todo =>
    todo.title.toLowerCase().includes(q) ||
    todo.description?.toLowerCase().includes(q) ||
    todo.category?.name.toLowerCase().includes(q) ||
    todo.tags?.some(tag => tag.name.toLowerCase().includes(q))
  )
}

/** Resumen de una línea: vencidas, para hoy y en los próximos 7 días. */
export function openTodosSummary(open: GroupableTodo[], now: Date): string {
  let overdue = 0
  let dueToday = 0
  let week = 0
  for (const t of open) {
    if (!t.due_date) continue
    const days = differenceInCalendarDays(new Date(t.due_date), now)
    if (days < 0) overdue++
    else if (days === 0) dueToday++
    else if (days <= 7) week++
  }
  const parts: string[] = []
  if (overdue) parts.push(`${overdue} ${overdue === 1 ? 'vencida' : 'vencidas'}`)
  if (dueToday) parts.push(`${dueToday} para hoy`)
  if (week) parts.push(`${week} en los próximos 7 días`)
  if (parts.length) return parts.join(' · ')
  return open.length ? 'Nada vence esta semana' : 'Nada pendiente'
}

/** Las hechas, de la más reciente a la más antigua, en un único grupo. */
export function groupCompleted<T extends GroupableTodo>(list: T[]): TodoGroup<T>[] {
  const time = (t: T) => new Date(t.completed_at ?? t.updated_at).getTime()
  const items = [...list].sort((a, b) => time(b) - time(a))
  return items.length ? [{ key: 'done', label: 'Hechas', tone: 'done', order: 0, items }] : []
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Vencidas, hoy, mañana, cada día de esta semana, más adelante y sin fecha. */
export function groupByDue<T extends GroupableTodo>(list: T[], now: Date): TodoGroup<T>[] {
  const map = new Map<string, TodoGroup<T>>()
  const put = (key: string, make: () => Omit<TodoGroup<T>, 'items' | 'key'>, todo: T) => {
    let group = map.get(key)
    if (!group) {
      group = { key, items: [], ...make() }
      map.set(key, group)
    }
    group.items.push(todo)
  }

  for (const todo of list) {
    if (!todo.due_date) {
      put('none', () => ({ label: 'Sin fecha', tone: 'none', order: 100000 }), todo)
      continue
    }
    const due = new Date(todo.due_date)
    const days = differenceInCalendarDays(due, now)
    if (days < 0) {
      put('overdue', () => ({ label: 'Vencidas', tone: 'overdue', order: -1 }), todo)
    } else if (days === 0) {
      put('today', () => ({ label: 'Hoy', sublabel: format(now, 'EEE d MMM', { locale: es }), tone: 'today', order: 0 }), todo)
    } else if (days === 1) {
      put('tomorrow', () => ({ label: 'Mañana', sublabel: format(due, 'EEE d MMM', { locale: es }), tone: 'soon', order: 1 }), todo)
    } else if (days <= 6) {
      put(format(due, 'yyyy-MM-dd'), () => ({
        label: capitalize(format(due, 'EEEE', { locale: es })),
        sublabel: format(due, 'd MMM', { locale: es }),
        tone: days <= 3 ? 'soon' : 'later',
        order: days,
      }), todo)
    } else {
      put('later', () => ({
        label: 'Más adelante',
        sublabel: `desde ${format(addDays(now, 7), 'd MMM', { locale: es })}`,
        tone: 'later',
        order: 1000,
      }), todo)
    }
  }

  const groups = [...map.values()].sort((a, b) => a.order - b.order)
  for (const g of groups) g.items.sort(byDueThenPriority)
  return groups
}

/**
 * La tarea a la que dedicarse ahora: sin terminar, la que vence antes (las
 * atrasadas primero) y, a igual fecha, la de más prioridad. Las sin fecha van
 * al final. Null si no queda nada por hacer.
 */
export function nextTodo<T extends GroupableTodo & { status: string }>(todos: T[]): T | null {
  const open = todos.filter(t => t.status === 'pending' || t.status === 'in_progress')
  return [...open].sort(byDueThenPriority)[0] ?? null
}
