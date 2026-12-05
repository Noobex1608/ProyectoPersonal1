import type { Category, CategoryInsert, CategoryUpdate } from '@/interfaces'
import {
  defaultStorage,
  enqueueCreate,
  enqueueDelete,
  enqueueUpdate,
  loadOps,
  saveOps,
  type OutboxOp
} from './outbox'

/** Categorías creadas, editadas o borradas sin conexión. Ver utils/outbox. */

export type CategoryCreatePayload = Omit<CategoryInsert, 'user_id'>
export type CategoryOp = OutboxOp<CategoryCreatePayload, CategoryUpdate>
export type CategoryCreateOp = Extract<CategoryOp, { kind: 'create' }>

const outboxKey = (userId: string) => `apunta:outbox-categories:${userId}`

export function loadCategoryOps(userId: string, storage = defaultStorage()): CategoryOp[] {
  return loadOps<CategoryCreatePayload, CategoryUpdate>(outboxKey(userId), storage)
}

export function saveCategoryOps(userId: string, ops: CategoryOp[], storage = defaultStorage()): void {
  saveOps(outboxKey(userId), ops, storage)
}

export function queueCategoryCreate(ops: CategoryOp[], payload: CategoryCreatePayload, now = new Date()) {
  return enqueueCreate<CategoryCreatePayload, CategoryUpdate>(ops, payload, now)
}

export function queueCategoryUpdate(ops: CategoryOp[], id: string, updates: CategoryUpdate): CategoryOp[] {
  return enqueueUpdate(ops, id, updates, {
    intoCreate: (create, update) => ({ ...create, ...update }) as CategoryCreatePayload,
    intoUpdate: (previous, next) => ({ ...previous, ...next })
  })
}

export function queueCategoryDelete(ops: CategoryOp[], id: string): CategoryOp[] {
  return enqueueDelete(ops, id)
}

export function toLocalCategory(op: CategoryCreateOp, userId: string): Category {
  return {
    id: op.localId,
    user_id: userId,
    created_at: op.createdAt,
    name: op.payload.name,
    color: op.payload.color ?? '#5F6B73',
    icon: op.payload.icon ?? null
  } as Category
}

const byName = (a: Category, b: Category) => a.name.localeCompare(b.name)

/** Las categorías del servidor con los cambios pendientes encima, por nombre. */
export function applyCategoryOps(serverCategories: Category[], ops: CategoryOp[], userId: string): Category[] {
  let list = [...serverCategories]
  for (const op of ops) {
    if (op.kind === 'create') list.push(toLocalCategory(op, userId))
    else if (op.kind === 'update') list = list.map(c => (c.id === op.id ? ({ ...c, ...op.payload } as Category) : c))
    else list = list.filter(c => c.id !== op.id)
  }
  return list.sort(byName)
}
