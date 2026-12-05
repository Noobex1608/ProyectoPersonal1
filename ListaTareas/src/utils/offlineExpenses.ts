import type { Expense, ExpenseInput } from './expenses'
import {
  defaultStorage,
  enqueueCreate,
  enqueueDelete,
  enqueueUpdate,
  loadOps,
  saveOps,
  type OutboxOp
} from './outbox'

/** Gastos apuntados, editados o borrados sin conexión. Ver utils/outbox. */

export type ExpenseOp = OutboxOp<ExpenseInput, ExpenseInput>
export type ExpenseCreateOp = Extract<ExpenseOp, { kind: 'create' }>

const outboxKey = (userId: string) => `apunta:outbox-expenses:${userId}`

export function loadExpenseOps(userId: string, storage = defaultStorage()): ExpenseOp[] {
  return loadOps<ExpenseInput, ExpenseInput>(outboxKey(userId), storage)
}

export function saveExpenseOps(userId: string, ops: ExpenseOp[], storage = defaultStorage()): void {
  saveOps(outboxKey(userId), ops, storage)
}

export function queueExpenseCreate(ops: ExpenseOp[], input: ExpenseInput, now = new Date()) {
  return enqueueCreate<ExpenseInput, ExpenseInput>(ops, input, now)
}

// El formulario siempre manda el gasto completo: la última versión gana
const replace = (_previous: ExpenseInput, next: ExpenseInput) => next

export function queueExpenseUpdate(ops: ExpenseOp[], id: string, input: ExpenseInput): ExpenseOp[] {
  return enqueueUpdate(ops, id, input, { intoCreate: replace, intoUpdate: replace })
}

export function queueExpenseDelete(ops: ExpenseOp[], id: string): ExpenseOp[] {
  return enqueueDelete(ops, id)
}

export function toLocalExpense(op: ExpenseCreateOp, userId: string): Expense {
  return { id: op.localId, user_id: userId, source: 'app', created_at: op.createdAt, ...op.payload }
}

const byDateDesc = (a: Expense, b: Expense) => b.spent_at.localeCompare(a.spent_at)

/**
 * Los gastos del servidor con los cambios pendientes encima, dentro del rango
 * cargado [from, to) si se indica.
 */
export function applyExpenseOps(
  serverExpenses: Expense[],
  ops: ExpenseOp[],
  userId: string,
  range: { from: string; to: string } | null = null
): Expense[] {
  let list = [...serverExpenses]
  for (const op of ops) {
    if (op.kind === 'create') list.push(toLocalExpense(op, userId))
    else if (op.kind === 'update') list = list.map(e => (e.id === op.id ? { ...e, ...op.payload } : e))
    else list = list.filter(e => e.id !== op.id)
  }
  const inRange = (e: Expense) => !range || (e.spent_at >= range.from && e.spent_at < range.to)
  return list.filter(inRange).sort(byDateDesc)
}
