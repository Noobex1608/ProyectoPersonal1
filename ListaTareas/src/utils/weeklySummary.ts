import { addDays, differenceInCalendarDays } from 'date-fns'
import type { Expense, ExpenseCategory } from './expenses'
import {
  budgetStatus,
  categoryBreakdown,
  comparisonLabel,
  expensesBetween,
  getPeriod,
  sumExpenses,
  type BudgetStatus,
  type Period,
} from './expenseStats'

/**
 * «Tu semana» del dashboard: junta tareas y gastos de la semana en curso
 * (de lunes a domingo), como el resumen que el bot manda el domingo.
 */

export interface SummaryTodo {
  status: string
  due_date: string | null
  completed_at?: string | null
}

export interface WeeklySummary {
  period: Period
  tasks: {
    /** Completadas desde el lunes */
    done: number
    /** Pendientes que vencen de hoy al domingo */
    dueRest: number
    /** Pendientes con la fecha ya pasada */
    overdue: number
    /** Entregas en los próximos 7 días (desde mañana) */
    upcoming: number
  }
  money: {
    spent: number
    count: number
    /** «$4.00 más que la semana pasada a estas alturas», o '' sin datos previos */
    comparison: string
    budget: number | null
    status: BudgetStatus
    topCategory: { category: ExpenseCategory; amount: number } | null
  }
  /** Una frase que resume la semana, lo primero que se lee */
  headline: string
}

const isOpen = (t: SummaryTodo) => t.status === 'pending' || t.status === 'in_progress'

export function buildWeeklySummary(params: {
  todos: SummaryTodo[]
  expenses: Expense[]
  budget: number | null
  now: Date
}): WeeklySummary {
  const { todos, expenses, budget, now } = params
  const period = getPeriod('week', 0, now)

  const inWeek = (iso: string | null | undefined) => {
    if (!iso) return false
    const d = new Date(iso)
    return d >= period.start && d < period.end
  }

  const done = todos.filter(t => t.status === 'completed' && inWeek(t.completed_at)).length
  let dueRest = 0
  let overdue = 0
  let upcoming = 0
  for (const t of todos) {
    if (!isOpen(t) || !t.due_date) continue
    const due = new Date(t.due_date)
    if (due < now) overdue++
    else if (due < period.end) dueRest++
    const days = differenceInCalendarDays(due, now)
    if (days >= 1 && days <= 7) upcoming++
  }

  const weekExpenses = expensesBetween(expenses, period.start, period.end)
  const spent = sumExpenses(weekExpenses)
  const top = categoryBreakdown(weekExpenses)[0]

  const money = {
    spent,
    count: weekExpenses.length,
    comparison: comparisonLabel({ expenses, mode: 'week', offset: 0, period, total: spent, now }),
    budget,
    status: budgetStatus(spent, budget, 0),
    topCategory: top ? { category: top.category, amount: top.amount } : null,
  }

  return { period, tasks: { done, dueRest, overdue, upcoming }, money, headline: headline(done, dueRest, overdue, money.status, budget) }
}

function headline(done: number, dueRest: number, overdue: number, status: BudgetStatus, budget: number | null): string {
  const overBudget = budget !== null && status.state === 'over'
  if (overdue > 0 && overBudget) return 'Semana apretada: tienes entregas atrasadas y te pasaste del presupuesto.'
  if (overdue > 0) return `Tienes ${overdue} ${overdue === 1 ? 'entrega atrasada' : 'entregas atrasadas'}: empieza por ahí.`
  if (overBudget) return 'Vas al día con las tareas, pero te pasaste del presupuesto.'
  if (budget !== null && status.state === 'warn') {
    return dueRest > 0
      ? `Te quedan ${dueRest} ${dueRest === 1 ? 'entrega' : 'entregas'} esta semana y poco margen de presupuesto.`
      : 'Sin entregas pendientes esta semana; ojo, que el presupuesto se acaba.'
  }
  if (dueRest > 0) return `Te ${dueRest === 1 ? 'queda 1 entrega' : `quedan ${dueRest} entregas`} esta semana${done ? ` y ya cerraste ${done}` : ''}.`
  if (done > 0) return `Semana al día: cerraste ${done} ${done === 1 ? 'tarea' : 'tareas'} y no te queda nada pendiente.`
  return 'Semana tranquila: nada vence hasta el domingo.'
}

/** Domingo de la semana del resumen (para el subtítulo). */
export function weekLastDay(period: Period): Date {
  return addDays(period.end, -1)
}
