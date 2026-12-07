import type { Category, Tag, TodoInsert, TodoUpdate, TodoWithRelations } from '@/interfaces'
import {
  defaultStorage,
  enqueueCreate,
  enqueueDelete,
  enqueueUpdate,
  isLocalId,
  loadOps,
  saveOps,
  type OutboxOp
} from './outbox'

/**
 * Cambios de tareas hechos sin conexión (crear, editar, completar, borrar).
 * Ver utils/outbox para cómo se guardan y compactan.
 */

export interface TodoCreatePayload {
  data: TodoInsert
  /** Las etiquetas completas, para pintarlas antes de sincronizar */
  tags: Tag[]
}

export interface TodoUpdatePayload {
  updates: TodoUpdate
  /** undefined: no se tocan las etiquetas */
  tags?: Tag[]
}

export type TodoOp = OutboxOp<TodoCreatePayload, TodoUpdatePayload>
export type TodoCreateOp = Extract<TodoOp, { kind: 'create' }>

export const isLocalTodoId = isLocalId

const outboxKey = (userId: string) => `apunta:outbox-todos:${userId}`
// Versión anterior: solo tareas creadas, [{ localId, createdAt, data, tags }]
const legacyKey = (userId: string) => `apunta:pending-todos:${userId}`

export function loadTodoOps(userId: string, storage = defaultStorage()): TodoOp[] {
  const ops = loadOps<TodoCreatePayload, TodoUpdatePayload>(outboxKey(userId), storage)
  if (!storage) return ops
  try {
    const legacy = JSON.parse(storage.getItem(legacyKey(userId)) ?? '[]')
    if (!Array.isArray(legacy) || legacy.length === 0) return ops
    const migrated: TodoOp[] = legacy
      .filter(item => item && typeof item.localId === 'string' && item.data)
      .reverse() // se guardaban de la más nueva a la más antigua
      .map(item => ({ kind: 'create', localId: item.localId, createdAt: item.createdAt, payload: { data: item.data, tags: item.tags ?? [] } }))
    const merged = [...migrated, ...ops]
    saveOps(outboxKey(userId), merged, storage)
    storage.removeItem(legacyKey(userId))
    return merged
  } catch {
    return ops
  }
}

export function saveTodoOps(userId: string, ops: TodoOp[], storage = defaultStorage()): void {
  saveOps(outboxKey(userId), ops, storage)
}

export function queueTodoCreate(ops: TodoOp[], data: TodoInsert, tags: Tag[], now = new Date()) {
  return enqueueCreate<TodoCreatePayload, TodoUpdatePayload>(ops, { data, tags }, now)
}

export function queueTodoUpdate(ops: TodoOp[], id: string, payload: TodoUpdatePayload): TodoOp[] {
  return enqueueUpdate(ops, id, payload, {
    intoCreate: (create, update) => ({
      data: { ...create.data, ...update.updates } as TodoInsert,
      tags: update.tags ?? create.tags
    }),
    intoUpdate: (previous, next) => ({
      updates: { ...previous.updates, ...next.updates },
      tags: next.tags ?? previous.tags
    })
  })
}

export function queueTodoDelete(ops: TodoOp[], id: string): TodoOp[] {
  return enqueueDelete(ops, id)
}

/** La tarea tal y como se pinta mientras espera a subirse. */
export function toLocalTodo(op: TodoCreateOp, userId: string, categories: Category[] = []): TodoWithRelations {
  const { data, tags } = op.payload
  return {
    id: op.localId,
    user_id: userId,
    title: data.title,
    description: data.description ?? null,
    status: data.status ?? 'pending',
    priority: data.priority ?? 'medium',
    due_date: data.due_date ?? null,
    completed_at: data.completed_at ?? null,
    category_id: data.category_id ?? null,
    moodle_uid: data.moodle_uid ?? null,
    reminder_sent: false,
    reminders: data.reminders ?? [],
    created_at: op.createdAt,
    updated_at: op.createdAt,
    category: categories.find(c => c.id === data.category_id),
    subtasks: [],
    tags
  } as TodoWithRelations
}

/** Aplica una edición pendiente a la tarea que se muestra. */
export function patchTodo(todo: TodoWithRelations, payload: TodoUpdatePayload, categories: Category[] = []): TodoWithRelations {
  const next = { ...todo, ...payload.updates } as TodoWithRelations
  if (payload.tags) next.tags = payload.tags
  if ('category_id' in payload.updates) next.category = categories.find(c => c.id === payload.updates.category_id)
  return next
}

/**
 * Lo que debe verse: las tareas del servidor con los cambios pendientes encima.
 * Las creadas sin red van primero, de la más nueva a la más antigua.
 */
export function applyTodoOps(
  serverTodos: TodoWithRelations[],
  ops: TodoOp[],
  userId: string,
  categories: Category[] = []
): TodoWithRelations[] {
  let list = [...serverTodos]
  const created: TodoWithRelations[] = []
  for (const op of ops) {
    if (op.kind === 'create') created.unshift(toLocalTodo(op, userId, categories))
    else if (op.kind === 'update') list = list.map(t => (t.id === op.id ? patchTodo(t, op.payload, categories) : t))
    else list = list.filter(t => t.id !== op.id)
  }
  return [...created, ...list]
}
