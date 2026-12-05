import { describe, expect, it } from 'vitest'
import { enqueueCreate, enqueueDelete, enqueueUpdate, isRetryableError, loadOps, pendingIds, saveOps, type OutboxOp } from './outbox'
import { isNetworkError } from './networkError'

type Op = OutboxOp<{ title: string }, { title?: string; done?: boolean }>
const merge = {
  intoCreate: (c: { title: string }, u: { title?: string }) => ({ ...c, ...u }) as { title: string },
  intoUpdate: (a: object, b: object) => ({ ...a, ...b }),
}

function memoryStorage() {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), data }
}

describe('outbox', () => {
  it('editar algo creado sin red se funde con su creación', () => {
    const { ops, op } = enqueueCreate<{ title: string }, { title?: string }>([], { title: 'A' })
    const next = enqueueUpdate(ops, op.localId, { title: 'B' }, merge)
    expect(next).toHaveLength(1)
    expect(next[0]).toMatchObject({ kind: 'create', payload: { title: 'B' } })
  })

  it('dos ediciones de lo mismo se juntan en una', () => {
    let ops: Op[] = []
    ops = enqueueUpdate(ops, 'srv-1', { title: 'B' }, merge)
    ops = enqueueUpdate(ops, 'srv-1', { done: true }, merge)
    expect(ops).toEqual([{ kind: 'update', id: 'srv-1', payload: { title: 'B', done: true } }])
  })

  it('borrar lo creado sin red lo quita sin dejar rastro; borrar lo subido descarta sus ediciones', () => {
    const { ops, op } = enqueueCreate<{ title: string }, { title?: string }>([], { title: 'A' })
    expect(enqueueDelete(ops, op.localId)).toEqual([])
    const withEdit = enqueueUpdate<{ title: string }, { title?: string }>([], 'srv-1', { title: 'B' }, merge)
    expect(enqueueDelete(withEdit, 'srv-1')).toEqual([{ kind: 'delete', id: 'srv-1' }])
  })

  it('marca como pendientes lo creado y lo editado', () => {
    const { ops, op } = enqueueCreate<{ title: string }, { title?: string }>([], { title: 'A' })
    const all = enqueueDelete(enqueueUpdate(ops, 'srv-1', { title: 'B' }, merge), 'srv-2')
    expect(pendingIds(all)).toEqual(new Set([op.localId, 'srv-1']))
  })

  it('persiste y descarta entradas corruptas', () => {
    const storage = memoryStorage()
    saveOps('k', [{ kind: 'delete', id: 'x' }], storage)
    expect(loadOps('k', storage)).toEqual([{ kind: 'delete', id: 'x' }])
    storage.setItem('k', JSON.stringify([{ kind: 'delete' }, { kind: 'raro', id: 'y' }]))
    expect(loadOps('k', storage)).toEqual([])
    saveOps('k', [], storage)
    expect(storage.data.size).toBe(0)
  })

  it('red caída o sesión caducada: parar y reintentar', () => {
    expect(isRetryableError(new TypeError('Failed to fetch'), isNetworkError)).toBe(true)
    expect(isRetryableError(new Error('Sesión expirada. Por favor, inicia sesión nuevamente.'), isNetworkError)).toBe(true)
    expect(isRetryableError({ message: 'JWT expired' }, isNetworkError)).toBe(true)
    expect(isRetryableError(new Error('violates foreign key'), isNetworkError)).toBe(false)
  })
})
