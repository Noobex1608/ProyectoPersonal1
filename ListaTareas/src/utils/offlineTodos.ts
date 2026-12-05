import type { Category, Tag, TodoInsert, TodoWithRelations } from '@/interfaces'

/**
 * Tareas creadas sin conexión: se guardan en el dispositivo (localStorage, por
 * usuario) y se suben a Supabase cuando vuelve la red. Mientras tanto se muestran
 * en la lista con un id `local-…`.
 */

export const LOCAL_ID_PREFIX = 'local-'

export interface QueuedTodo {
  localId: string
  createdAt: string
  data: TodoInsert
  /** Las etiquetas completas, para pintarlas antes de sincronizar */
  tags: Tag[]
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const storageKey = (userId: string) => `apunta:pending-todos:${userId}`

function defaultStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function isLocalTodoId(id: string): boolean {
  return id.startsWith(LOCAL_ID_PREFIX)
}

export function loadQueue(userId: string, storage = defaultStorage()): QueuedTodo[] {
  if (!storage) return []
  try {
    const parsed = JSON.parse(storage.getItem(storageKey(userId)) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(item => item && typeof item.localId === 'string' && item.data) : []
  } catch {
    return []
  }
}

export function saveQueue(userId: string, queue: QueuedTodo[], storage = defaultStorage()): void {
  if (!storage) return
  if (queue.length === 0) storage.removeItem(storageKey(userId))
  else storage.setItem(storageKey(userId), JSON.stringify(queue))
}

export function newQueuedTodo(data: TodoInsert, tags: Tag[], now = new Date()): QueuedTodo {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${now.getTime()}-${Math.random().toString(36).slice(2)}`
  return { localId: `${LOCAL_ID_PREFIX}${random}`, createdAt: now.toISOString(), data, tags }
}

/** La tarea tal y como se pinta mientras espera a subirse. */
export function toLocalTodo(item: QueuedTodo, userId: string, categories: Category[] = []): TodoWithRelations {
  const { data } = item
  return {
    id: item.localId,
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
    created_at: item.createdAt,
    updated_at: item.createdAt,
    category: categories.find(c => c.id === data.category_id),
    subtasks: [],
    tags: item.tags,
  } as TodoWithRelations
}
