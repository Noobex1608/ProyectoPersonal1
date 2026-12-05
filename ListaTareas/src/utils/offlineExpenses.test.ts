import { describe, expect, it } from 'vitest'
import type { Expense, ExpenseInput } from './expenses'
import { applyExpenseOps, queueExpenseCreate, queueExpenseDelete, queueExpenseUpdate } from './offlineExpenses'

const input = (amount: number, spent_at: string): ExpenseInput => ({ amount, category: 'comida', description: null, spent_at })
const server = (id: string, amount: number, spent_at: string) => ({ id, amount, category: 'comida', description: null, spent_at, source: 'app', created_at: spent_at, user_id: 'ana' }) as Expense

describe('offlineExpenses', () => {
  it('aplica altas, ediciones y bajas y respeta el rango cargado', () => {
    let { ops } = queueExpenseCreate([], input(4, '2027-03-10T12:00:00Z'))
    ops = queueExpenseCreate(ops, input(9, '2027-02-01T12:00:00Z')).ops // fuera del rango
    ops = queueExpenseUpdate(ops, 'a', input(7, '2027-03-09T12:00:00Z'))
    ops = queueExpenseDelete(ops, 'b')
    const list = applyExpenseOps(
      [server('a', 3, '2027-03-09T12:00:00Z'), server('b', 5, '2027-03-08T12:00:00Z')],
      ops,
      'ana',
      { from: '2027-03-08T00:00:00Z', to: '2027-03-15T00:00:00Z' }
    )
    expect(list.map(e => e.amount)).toEqual([4, 7])
    expect(list[0]!.id).toMatch(/^local-/)
  })

  it('la última edición de un gasto creado sin red sustituye a la anterior', () => {
    const { ops, op } = queueExpenseCreate([], input(4, '2027-03-10T12:00:00Z'))
    const next = queueExpenseUpdate(ops, op.localId, input(6, '2027-03-10T12:00:00Z'))
    expect(next).toHaveLength(1)
    expect(next[0]).toMatchObject({ kind: 'create', payload: { amount: 6 } })
  })
})
