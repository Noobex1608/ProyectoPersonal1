import { describe, expect, it } from 'vitest'
import type { Expense, ExpenseCategory } from './expenses'
import {
  budgetStatus,
  categoryBreakdown,
  comparisonLabel,
  dayBars,
  dayLabel,
  expensesBetween,
  getPeriod,
  groupByDay,
  periodLabel,
  sumExpenses,
} from './expenseStats'

// Miércoles 10 de marzo de 2027, 18:00 en Guayaquil (TZ de los tests)
const NOW = new Date('2027-03-10T18:00:00-05:00')

let nextId = 0
function expense(spentAt: string, amount: number, category: ExpenseCategory = 'comida'): Expense {
  return { id: String(++nextId), amount, category, description: null, spent_at: new Date(spentAt).toISOString() } as Expense
}

describe('getPeriod', () => {
  it('la semana va de lunes a lunes', () => {
    const p = getPeriod('week', 0, NOW)
    expect(p.start).toEqual(new Date('2027-03-08T00:00:00-05:00'))
    expect(p.end).toEqual(new Date('2027-03-15T00:00:00-05:00'))
    expect(p.previousStart).toEqual(new Date('2027-03-01T00:00:00-05:00'))
  })

  it('el mes respeta el desplazamiento', () => {
    const p = getPeriod('month', -1, NOW)
    expect(p.start).toEqual(new Date('2027-02-01T00:00:00-05:00'))
    expect(p.end).toEqual(new Date('2027-03-01T00:00:00-05:00'))
    expect(p.previousStart).toEqual(new Date('2027-01-01T00:00:00-05:00'))
  })
})

describe('periodLabel', () => {
  it('semana dentro de un mes y entre dos meses', () => {
    expect(periodLabel('week', new Date('2027-03-08T00:00:00-05:00'))).toBe('8 – 14 de marzo')
    expect(periodLabel('week', new Date('2027-03-29T00:00:00-05:00'))).toBe('29 de mar – 4 de abr')
  })

  it('mes con mayúscula inicial', () => {
    expect(periodLabel('month', new Date('2027-03-01T00:00:00-05:00'))).toBe('Marzo de 2027')
  })
})

describe('totales y filtros', () => {
  const items = [
    expense('2027-03-07T20:00:00-05:00', 99), // domingo: semana anterior
    expense('2027-03-08T09:00:00-05:00', 4.5),
    expense('2027-03-10T13:00:00-05:00', 10),
  ]

  it('expensesBetween incluye el inicio y excluye el final', () => {
    const p = getPeriod('week', 0, NOW)
    expect(expensesBetween(items, p.start, p.end).map(e => e.amount)).toEqual([4.5, 10])
  })

  it('sumExpenses', () => {
    expect(sumExpenses(items)).toBeCloseTo(113.5)
    expect(sumExpenses([])).toBe(0)
  })
})

describe('comparisonLabel', () => {
  const period = getPeriod('week', 0, NOW)

  it('en la semana en curso compara solo hasta el mismo punto', () => {
    const expenses = [
      expense('2027-03-02T10:00:00-05:00', 20), // martes pasado: cuenta
      expense('2027-03-05T10:00:00-05:00', 500), // viernes pasado: todavía no
      expense('2027-03-09T10:00:00-05:00', 30),
    ]
    expect(comparisonLabel({ expenses, mode: 'week', offset: 0, period, total: 30, now: NOW }))
      .toBe('$10.00 más que la semana pasada a estas alturas')
  })

  it('vacío si el periodo anterior no tuvo gastos', () => {
    expect(comparisonLabel({ expenses: [], mode: 'week', offset: 0, period, total: 30, now: NOW })).toBe('')
  })

  it('igual y menos, en un periodo cerrado', () => {
    const past = getPeriod('month', -1, NOW)
    const expenses = [expense('2027-01-15T10:00:00-05:00', 40)]
    expect(comparisonLabel({ expenses, mode: 'month', offset: -1, period: past, total: 40, now: NOW }))
      .toBe('lo mismo que el mes pasado')
    expect(comparisonLabel({ expenses, mode: 'month', offset: -1, period: past, total: 15, now: NOW }))
      .toBe('$25.00 menos que el mes pasado')
  })
})

describe('budgetStatus', () => {
  it('sin presupuesto', () => {
    expect(budgetStatus(50, null, 0)).toEqual({ percent: 0, state: 'ok', message: '' })
  })

  it.each([
    [40, 0, 'ok', 'Te quedan $60.00'],
    [85, 0, 'warn', 'Te quedan $15.00 para el resto de la semana'],
    [120, 0, 'over', 'Te pasaste por $20.00'],
    [85, -1, 'warn', 'Sobraron $15.00'],
  ])('gasto %d (offset %d) → %s', (total, offset, state, message) => {
    expect(budgetStatus(total, 100, offset)).toMatchObject({ state, message })
  })
})

describe('dayBars', () => {
  it('una barra por día, relativa al día con más gasto', () => {
    const period = getPeriod('week', 0, NOW)
    const bars = dayBars(
      [expense('2027-03-08T09:00:00-05:00', 10), expense('2027-03-10T09:00:00-05:00', 0.1)],
      period,
      'week',
      NOW
    )
    expect(bars).toHaveLength(7)
    expect(bars[0]).toMatchObject({ key: '2027-03-08', amount: 10, height: 100, tick: 'Lu', isFuture: false })
    expect(bars[2]).toMatchObject({ isToday: true, height: 4 }) // mínimo visible
    expect(bars[3]).toMatchObject({ isFuture: true, height: 0 })
  })

  it('en el mes solo marca el 1 y los múltiplos de 5', () => {
    const bars = dayBars([], getPeriod('month', 0, NOW), 'month', NOW)
    expect(bars).toHaveLength(31)
    expect(bars.filter(b => b.tick).map(b => b.tick)).toEqual(['1', '5', '10', '15', '20', '25', '30'])
  })
})

describe('categoryBreakdown', () => {
  it('ordena de mayor a menor con porcentajes', () => {
    const result = categoryBreakdown([
      expense('2027-03-08T09:00:00-05:00', 10, 'transporte'),
      expense('2027-03-08T10:00:00-05:00', 20, 'comida'),
      expense('2027-03-09T10:00:00-05:00', 10, 'comida'),
    ])
    expect(result).toEqual([
      { category: 'comida', amount: 30, percent: 75, share: 100 },
      { category: 'transporte', amount: 10, percent: 25, share: (10 / 30) * 100 },
    ])
  })
})

describe('agrupar por día', () => {
  it('dayLabel', () => {
    expect(dayLabel('2027-03-10', NOW)).toBe('Hoy')
    expect(dayLabel('2027-03-09', NOW)).toBe('Ayer')
    expect(dayLabel('2027-03-05', NOW)).toBe('Viernes 5 de marzo')
  })

  it('groupByDay usa el día local y suma cada grupo', () => {
    const groups = groupByDay(
      [
        expense('2027-03-10T21:00:00-05:00', 3), // 02:00 UTC del 11, pero el 10 en local
        expense('2027-03-10T08:00:00-05:00', 2),
        expense('2027-03-09T08:00:00-05:00', 5),
      ],
      NOW
    )
    expect(groups.map(g => [g.day, g.total, g.label])).toEqual([
      ['2027-03-10', 5, 'Hoy'],
      ['2027-03-09', 5, 'Ayer'],
    ])
  })
})
