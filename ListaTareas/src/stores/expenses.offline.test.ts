import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

// Supabase de mentira: cada consulta encadenada acaba en `respond(acción, datos)`
type Action = 'select' | 'insert' | 'update' | 'delete'
const respond = vi.fn<(action: Action, payload: any) => { data: any; error: any }>()
const calls: { action: Action; payload: any }[] = []

function query() {
  let action: Action = 'select'
  let payload: any = null
  const builder: any = {
    select: () => builder,
    insert: (p: any) => ((action = 'insert'), (payload = p), builder),
    update: (p: any) => ((action = 'update'), (payload = p), builder),
    delete: () => ((action = 'delete'), builder),
    eq: (_c: string, v: any) => ((payload = action === 'delete' ? v : payload), builder),
    gte: () => builder,
    lt: () => builder,
    order: () => builder,
    limit: () => builder,
    single: () => builder,
    then: (ok: any, ko: any) => {
      calls.push({ action, payload })
      try {
        return Promise.resolve(respond(action, payload)).then(ok, ko)
      } catch (err) {
        return Promise.reject(err).then(ok, ko)
      }
    },
  }
  return builder
}

vi.mock('@/lib/supabase', () => ({ supabase: { from: () => query() } }))
vi.mock('@/repositories', () => ({ AuthRepository: class {} }))

const { useExpensesStore } = await import('./expenses')
const { useAuthStore } = await import('./auth')

function memoryStorage() {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), data }
}

const FROM = new Date('2027-03-08T00:00:00Z')
const TO = new Date('2027-03-15T00:00:00Z')
const row = (id: string, amount: number) => ({ id, user_id: 'ana', amount: String(amount), category: 'comida', description: null, spent_at: '2027-03-09T12:00:00Z', source: 'app', created_at: '2027-03-09T12:00:00Z' })
const input = (amount: number) => ({ amount, category: 'comida' as const, description: null, spent_at: '2027-03-10T12:00:00Z' })

let online = true

describe('gastos sin conexión', () => {
  beforeEach(async () => {
    online = true
    calls.length = 0
    respond.mockReset()
    vi.stubGlobal('navigator', { get onLine() { return online } })
    vi.stubGlobal('localStorage', memoryStorage())
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setActivePinia(createPinia())
    useAuthStore().user = { id: 'ana' } as any
  })

  async function loaded() {
    const store = useExpensesStore()
    respond.mockReturnValueOnce({ data: [row('a', 3), row('b', 5)], error: null })
    await store.fetchRange(FROM, TO)
    calls.length = 0
    return store
  }

  it('apuntar, editar y borrar sin red; todo se sube al volver la conexión', async () => {
    const store = await loaded()
    online = false

    const created = await store.createExpense(input(4))
    expect(created).toMatchObject({ error: null, queued: true })
    expect((await store.updateExpense('a', input(7))).queued).toBe(true)
    expect((await store.deleteExpense('b')).queued).toBe(true)
    expect(calls).toEqual([])
    expect(store.expenses.map(e => e.amount)).toEqual([4, 7])
    expect(store.unsyncedIds.has(created.data!.id)).toBe(true)

    online = true
    respond.mockImplementation((action, payload) => {
      if (action === 'insert') return { data: { ...row('srv-new', payload.amount), spent_at: payload.spent_at }, error: null }
      if (action === 'update') return { data: { ...row('a', payload.amount), spent_at: payload.spent_at }, error: null }
      return { data: null, error: null }
    })
    await store.syncPending()

    expect(calls.map(c => c.action)).toEqual(['insert', 'update', 'delete'])
    expect(store.pendingOps).toEqual([])
    expect(store.expenses.map(e => e.id).sort()).toEqual(['a', 'srv-new'])
  })

  it('si la red cae a mitad del guardado, el gasto se encola', async () => {
    const store = await loaded()
    respond.mockReturnValueOnce({ data: null, error: { message: 'TypeError: Failed to fetch' } })
    const result = await store.createExpense(input(2))
    expect(result.queued).toBe(true)
    expect(store.pendingOps).toHaveLength(1)
  })
})
