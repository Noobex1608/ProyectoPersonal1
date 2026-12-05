import { differenceInCalendarDays, format } from 'date-fns'
import { es } from 'date-fns/locale'

export type DueTone = 'late' | 'soon' | 'later' | 'none'

export interface DueInfo {
  /** Para chips: «Hoy», «En 3 días»… */
  short: string
  /** Para la cabecera: «Vence hoy», «Atrasada 2 días»… */
  long: string
  /** Fecha legible: «lunes 10 de marzo» */
  date: string
  tone: DueTone
}

/** Cuánto falta para una fecha de entrega, en texto y con un tono de color. */
export function dueInfo(dueDate: string | null, now: Date = new Date()): DueInfo {
  if (!dueDate) return { short: 'Sin fecha', long: 'Sin fecha de entrega', date: 'Sin fecha', tone: 'none' }
  const due = new Date(dueDate)
  const days = differenceInCalendarDays(due, now)
  const date = format(due, "EEEE d 'de' MMMM", { locale: es })
  if (days < 0) {
    const n = -days
    return { short: 'Atrasada', long: `Atrasada ${n} ${n === 1 ? 'día' : 'días'}`, date, tone: 'late' }
  }
  if (days === 0) return { short: 'Hoy', long: 'Vence hoy', date, tone: 'soon' }
  if (days === 1) return { short: 'Mañana', long: 'Vence mañana', date, tone: 'soon' }
  return {
    short: `En ${days} días`,
    long: `Vence en ${days} días`,
    date,
    tone: days <= 3 ? 'soon' : 'later',
  }
}

/** Tono de una nota de examen (0–100). */
export function scoreTone(score: number): 'good' | 'soon' | 'late' {
  if (score >= 70) return 'good'
  if (score >= 50) return 'soon'
  return 'late'
}
