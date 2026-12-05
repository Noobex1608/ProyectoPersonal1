import { describe, expect, it } from 'vitest'
import type { Expense, ExpenseCategory } from './expenses'
import { buildWeeklySummary, type SummaryTodo } from './weeklySummary'

// Miércoles 10 de marzo de 2027, 10:00 en Guayaquil: la semana va del 8 al 14
const NOW = new Date('2027-03-10T10:00:00-05:00')

const todo = (status: string, due_date: string | null, completed_at: string | null = null): SummaryTodo => ({ status, due_date, completed_at })

let id = 0
const expense = (at: string, amount: number, category: ExpenseCategory = 'comida'): Expense =>
  ({ id: String(++id), amount, category, description: null, spent_at: new Date(at).toISOString() }) as Expense

describe('buildWeeklySummary', () => {
  it('cuenta las tareas de la semana', () => {
    const { tasks } = buildWeeklySummary({
      todos: [
        todo('completed', null, '2027-03-09T12:00:00-05:00'), // hecha esta semana
        todo('completed', null, '2027-03-05T12:00:00-05:00'), // hecha la semana pasada
        todo('pending', '2027-03-09T23:00:00-05:00'), // atrasada
        todo('in_progress', '2027-03-10T09:00:00-05:00'), // vencía hoy a las 9: atrasada
        todo('pending', '2027-03-10T23:00:00-05:00'), // hoy, aún a tiempo
        todo('pending', '2027-03-14T20:00:00-05:00'), // domingo
        todo('pending', '2027-03-16T10:00:00-05:00'), // la semana que viene
        todo('pending', null),
      ],
      expenses: [],
      budget: null,
      now: NOW,
    })
    expect(tasks).toEqual({ done: 1, dueRest: 2, overdue: 2, upcoming: 2 })
  })

  it('suma los gastos de la semana y su categoría principal', () => {
    const { money } = buildWeeklySummary({
      todos: [],
      expenses: [
        expense('2027-03-08T09:00:00-05:00', 10, 'transporte'),
        expense('2027-03-09T13:00:00-05:00', 25),
        expense('2027-03-02T13:00:00-05:00', 20), // martes pasado
      ],
      budget: 50,
      now: NOW,
    })
    expect(money).toMatchObject({ spent: 35, count: 2, topCategory: { category: 'comida', amount: 25 } })
    expect(money.status).toMatchObject({ percent: 70, state: 'ok' })
    expect(money.comparison).toBe('$15.00 más que la semana pasada a estas alturas')
  })

  it.each([
    [[todo('pending', '2027-03-09T10:00:00-05:00')], 60, 50, 'Semana apretada'],
    [[todo('pending', '2027-03-09T10:00:00-05:00')], 0, null, 'Tienes 1 entrega atrasada'],
    [[], 60, 50, 'te pasaste del presupuesto'],
    [[todo('pending', '2027-03-12T10:00:00-05:00')], 45, 50, 'poco margen de presupuesto'],
    [[todo('pending', '2027-03-12T10:00:00-05:00'), todo('completed', null, '2027-03-09T10:00:00-05:00')], 0, null, 'Te queda 1 entrega esta semana y ya cerraste 1'],
    [[todo('completed', null, '2027-03-09T10:00:00-05:00')], 0, null, 'Semana al día'],
    [[], 0, null, 'Semana tranquila'],
  ])('titular %#', (todos, spent, budget, expected) => {
    const expenses = spent ? [expense('2027-03-09T10:00:00-05:00', spent)] : []
    expect(buildWeeklySummary({ todos, expenses, budget, now: NOW }).headline).toContain(expected)
  })
})
