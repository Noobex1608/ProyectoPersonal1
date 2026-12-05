/**
 * Bandeja de salida para trabajar sin conexión: los cambios que no llegan a
 * Supabase se guardan en el dispositivo (localStorage, por usuario) y se aplican
 * en orden cuando vuelve la red. La usan tareas (offlineTodos) y gastos (offlineExpenses).
 *
 * Al encolar se compactan los cambios: editar algo creado sin red se funde con su
 * creación, dos ediciones seguidas se juntan y borrar algo que nunca se subió lo
 * quita de la bandeja sin más.
 */

export const LOCAL_ID_PREFIX = 'local-'

export type OutboxOp<C, U> =
  | { kind: 'create'; localId: string; createdAt: string; payload: C }
  | { kind: 'update'; id: string; payload: U }
  | { kind: 'delete'; id: string }

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function defaultStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function isLocalId(id: string): boolean {
  return id.startsWith(LOCAL_ID_PREFIX)
}

export function newLocalId(now = new Date()): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${now.getTime()}-${Math.random().toString(36).slice(2)}`
  return `${LOCAL_ID_PREFIX}${random}`
}

const isOp = (op: any): boolean =>
  !!op && ((op.kind === 'create' && typeof op.localId === 'string') ||
    ((op.kind === 'update' || op.kind === 'delete') && typeof op.id === 'string'))

export function loadOps<C, U>(key: string, storage = defaultStorage()): OutboxOp<C, U>[] {
  if (!storage) return []
  try {
    const parsed = JSON.parse(storage.getItem(key) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isOp) : []
  } catch {
    return []
  }
}

export function saveOps<C, U>(key: string, ops: OutboxOp<C, U>[], storage = defaultStorage()): void {
  if (!storage) return
  if (ops.length === 0) storage.removeItem(key)
  else {
    storage.setItem(key, JSON.stringify(ops))
    if (storage === defaultStorage()) requestPersistentStorage()
  }
}

let persistRequested = false

/**
 * Pide al navegador que no borre los datos de la app cuando falta espacio: ahí
 * están los cambios sin subir. Se pide la primera vez que hay algo pendiente.
 * Chrome lo concede solo (más aún con la app instalada) y Firefox pregunta.
 */
export function requestPersistentStorage(): void {
  if (persistRequested) return
  persistRequested = true
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage
  if (!storage?.persist || !storage.persisted) return
  storage
    .persisted()
    .then(already => (already ? true : storage.persist()))
    .catch(() => {})
}

export function enqueueCreate<C, U>(ops: OutboxOp<C, U>[], payload: C, now = new Date()) {
  const op = { kind: 'create' as const, localId: newLocalId(now), createdAt: now.toISOString(), payload }
  return { ops: [...ops, op], op }
}

export function enqueueUpdate<C, U>(
  ops: OutboxOp<C, U>[],
  id: string,
  payload: U,
  merge: { intoCreate: (create: C, update: U) => C; intoUpdate: (previous: U, next: U) => U }
): OutboxOp<C, U>[] {
  if (isLocalId(id)) {
    return ops.map(op => (op.kind === 'create' && op.localId === id ? { ...op, payload: merge.intoCreate(op.payload, payload) } : op))
  }
  const index = ops.findIndex(op => op.kind === 'update' && op.id === id)
  if (index === -1) return [...ops, { kind: 'update', id, payload }]
  return ops.map((op, i) => (i === index && op.kind === 'update' ? { ...op, payload: merge.intoUpdate(op.payload, payload) } : op))
}

export function enqueueDelete<C, U>(ops: OutboxOp<C, U>[], id: string): OutboxOp<C, U>[] {
  if (isLocalId(id)) return ops.filter(op => !(op.kind === 'create' && op.localId === id))
  // Las ediciones pendientes ya no importan: se borra
  return [...ops.filter(op => !(op.kind === 'update' && op.id === id)), { kind: 'delete', id }]
}

/** Ids con cambios sin subir (creados o editados), para marcarlos en la lista. */
export function pendingIds<C, U>(ops: OutboxOp<C, U>[]): Set<string> {
  return new Set(ops.flatMap(op => (op.kind === 'create' ? [op.localId] : op.kind === 'update' ? [op.id] : [])))
}

/** Fallos tras los que conviene parar y reintentar más tarde sin perder nada. */
export function isRetryableError(error: unknown, isNetworkError: (e: unknown) => boolean): boolean {
  if (isNetworkError(error)) return true
  const e = error as { message?: unknown; status?: unknown; code?: unknown } | null
  const message = typeof e?.message === 'string' ? e.message : ''
  return e?.status === 401 || /sesi[oó]n expirada|jwt/i.test(message)
}
