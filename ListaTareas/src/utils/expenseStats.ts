import {
  addDays,
  addMonths,
  addWeeks,
  differenceInCalendarDays,
  eachDayOfInterval,
  format,
  isSameDay,
  startOfMonth,
  startOfWeek,
} from 'date-fns'
import { es } from 'date-fns/locale'
import { formatMoney, type Expense, type ExpenseCategory } from './expenses'

/**
 * Cálculos de la vista de gastos: periodos, totales, presupuesto, barras por
 * día y desglose por categoría. Todo es puro (recibe `now`) para poder probarlo.
 */

export type PeriodMode = 'week' | 'month'

export interface Period {
  start: Date
  /** Exclusivo: primer instante del periodo siguiente */
  end: Date
  previousStart: Date
}

export function sumExpenses(items: Expense[]): number {
  return items.reduce((acc, e) => acc + e.amount, 0)
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Semana (de lunes a domingo) o mes, desplazado `offset` periodos desde el actual. */
export function getPeriod(mode: PeriodMode, offset: number, now: Date): Period {
  if (mode === 'week') {
    const start = addWeeks(startOfWeek(now, { weekStartsOn: 1 }), offset)
    return { start, end: addDays(start, 7), previousStart: addWeeks(start, -1) }
  }
  const start = addMonths(startOfMonth(now), offset)
  return { start, end: startOfMonth(addMonths(start, 1)), previousStart: addMonths(start, -1) }
}

export function periodLabel(mode: PeriodMode, start: Date): string {
  if (mode === 'month') return capitalize(format(start, "MMMM 'de' yyyy", { locale: es }))
  const last = addDays(start, 6)
  return start.getMonth() === last.getMonth()
    ? `${format(start, 'd')} – ${format(last, "d 'de' MMMM", { locale: es })}`
    : `${format(start, "d 'de' MMM", { locale: es })} – ${format(last, "d 'de' MMM", { locale: es })}`
}

export function expensesBetween(expenses: Expense[], from: Date, to: Date): Expense[] {
  const fromIso = from.toISOString()
  const toIso = to.toISOString()
  return expenses.filter(e => e.spent_at >= fromIso && e.spent_at < toIso)
}

/**
 * Compara el total con el periodo anterior. En el periodo en curso se compara
 * solo hasta el mismo punto (p. ej. lunes–miércoles contra lunes–miércoles).
 * Devuelve '' si el periodo anterior no tuvo gastos.
 */
export function comparisonLabel(params: {
  expenses: Expense[]
  mode: PeriodMode
  offset: number
  period: Period
  total: number
  now: Date
}): string {
  const { expenses, mode, offset, period, total, now } = params
  const cut = offset === 0
    ? new Date(period.previousStart.getTime() + (now.getTime() - period.start.getTime()))
    : period.start
  const previous = sumExpenses(expensesBetween(expenses, period.previousStart, cut))
  if (previous === 0) return ''
  const unit = mode === 'week' ? 'la semana pasada' : 'el mes pasado'
  const when = offset === 0 ? ' a estas alturas' : ''
  const diff = total - previous
  if (Math.abs(diff) < 0.005) return `lo mismo que ${unit}${when}`
  return `${formatMoney(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que ${unit}${when}`
}

export type BudgetState = 'ok' | 'warn' | 'over'

export interface BudgetStatus {
  percent: number
  state: BudgetState
  message: string
}

/** Estado del presupuesto semanal: avisa desde el 80 % y al pasarse. */
export function budgetStatus(total: number, budget: number | null, offset: number): BudgetStatus {
  if (budget === null) return { percent: 0, state: 'ok', message: '' }
  const percent = budget ? Math.round((total / budget) * 100) : 0
  const state: BudgetState = total > budget ? 'over' : percent >= 80 ? 'warn' : 'ok'
  const rest = budget - total
  let message: string
  if (state === 'over') message = `Te pasaste por ${formatMoney(-rest)}`
  else if (offset !== 0) message = `Sobraron ${formatMoney(rest)}`
  else if (state === 'warn') message = `Te quedan ${formatMoney(rest)} para el resto de la semana`
  else message = `Te quedan ${formatMoney(rest)}`
  return { percent, state, message }
}

export interface DayBar {
  key: string
  amount: number
  /** Altura en % respecto al día con más gasto (mínimo 4 si hubo gasto) */
  height: number
  isToday: boolean
  isFuture: boolean
  title: string
  tick: string
}

/** Una barra por día del periodo con lo gastado ese día. */
export function dayBars(expenses: Expense[], period: Period, mode: PeriodMode, now: Date): DayBar[] {
  const days = eachDayOfInterval({ start: period.start, end: addDays(period.end, -1) })
  const totals = new Map<string, number>()
  for (const e of expenses) {
    const key = format(new Date(e.spent_at), 'yyyy-MM-dd')
    totals.set(key, (totals.get(key) ?? 0) + e.amount)
  }
  const max = Math.max(...totals.values(), 0)
  return days.map(day => {
    const key = format(day, 'yyyy-MM-dd')
    const amount = totals.get(key) ?? 0
    const dayOfMonth = day.getDate()
    return {
      key,
      amount,
      height: max > 0 && amount > 0 ? Math.max(4, (amount / max) * 100) : 0,
      isToday: isSameDay(day, now),
      isFuture: day > now,
      title: capitalize(format(day, "EEEE d 'de' MMMM", { locale: es })),
      tick: mode === 'week'
        ? capitalize(format(day, 'EEEEEE', { locale: es }))
        : dayOfMonth === 1 || dayOfMonth % 5 === 0 ? String(dayOfMonth) : '',
    }
  })
}

export interface CategoryShare {
  category: ExpenseCategory
  amount: number
  /** % del total del periodo */
  percent: number
  /** Ancho de la barra respecto a la categoría mayor */
  share: number
}

/** Categorías de mayor a menor gasto. */
export function categoryBreakdown(expenses: Expense[]): CategoryShare[] {
  const total = sumExpenses(expenses)
  const totals = new Map<ExpenseCategory, number>()
  for (const e of expenses) totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount)
  const max = Math.max(...totals.values(), 0)
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([category, amount]) => ({
      category,
      amount,
      percent: total ? Math.round((amount / total) * 100) : 0,
      share: max ? (amount / max) * 100 : 0,
    }))
}

/** «Hoy», «Ayer» o «Lunes 10 de marzo» para una clave yyyy-MM-dd. */
export function dayLabel(key: string, now: Date): string {
  const date = new Date(`${key}T12:00:00`)
  const diff = differenceInCalendarDays(now, date)
  if (diff === 0) return 'Hoy'
  if (diff === 1) return 'Ayer'
  return capitalize(format(date, "EEEE d 'de' MMMM", { locale: es }))
}

export interface DayGroup {
  day: string
  items: Expense[]
  total: number
  label: string
}

/** Agrupa los gastos por día local, conservando el orden en que llegan. */
export function groupByDay(expenses: Expense[], now: Date): DayGroup[] {
  const map = new Map<string, Expense[]>()
  for (const e of expenses) {
    const key = format(new Date(e.spent_at), 'yyyy-MM-dd')
    map.set(key, [...(map.get(key) ?? []), e])
  }
  return [...map.entries()].map(([day, items]) => ({ day, items, total: sumExpenses(items), label: dayLabel(day, now) }))
}
