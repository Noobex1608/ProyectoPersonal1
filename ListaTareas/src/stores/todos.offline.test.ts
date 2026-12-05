import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const createWithTags = vi.fn()
const updateWithTags = vi.fn()
const remove = vi.fn()
const findAllWithRelations = vi.fn()
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/repositories', () => {
  class Stub {}
  return {
    TodoRepository: class {
      createWithTags = createWithTags
      updateWithTags = updateWithTags
      delete = remove
      findAllWithRelations = findAllWithRelations
    },
    CategoryRepository: Stub,
    AuthRepository: Stub,
    TagRepository: Stub,
  }
})

const { useTodosStore } = await import('./todos')
const { useAuthStore } = await import('./auth')

function memoryStorage() {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), data }
}

const KEY = 'apunta:outbox-todos:ana'
let online = true

async function storeWith(serverTodos: object[]) {
  const store = useTodosStore()
  findAllWithRelations.mockResolvedValue(serverTodos)
  await store.fetchTodos()
  return store
}

describe('tareas sin conexión', () => {
  beforeEach(() => {
    online = true
    vi.stubGlobal('navigator', { get onLine() { return online } })
    vi.stubGlobal('localStorage', memoryStorage())
    vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const fn of [createWithTags, updateWithTags, remove, findAllWithRelations]) fn.mockReset()
    setActivePinia(createPinia())
    useAuthStore().user = { id: 'ana' } as any
  })

  it('crear sin red: se guarda en el dispositivo y se sube al volver la conexión', async () => {
    const store = useTodosStore()
    online = false

    const result = await store.createTodo({ title: 'Entregar informe' })
    expect(result).toMatchObject({ success: true, queued: true })
    expect(createWithTags).not.toHaveBeenCalled()
    expect(store.unsyncedIds.has(store.todos[0]!.id)).toBe(true)
    expect(localStorage.getItem(KEY)).toContain('Entregar informe')

    online = true
    createWithTags.mockResolvedValue({ id: 'srv-1', title: 'Entregar informe' })
    await store.syncPending()

    expect(createWithTags).toHaveBeenCalledWith({ title: 'Entregar informe' }, 'ana', [])
    expect(store.todos.map(t => t.id)).toEqual(['srv-1'])
    expect(store.pendingOps).toEqual([])
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('si la red cae a mitad de la petición también se encola', async () => {
    const store = useTodosStore()
    createWithTags.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const result = await store.createTodo({ title: 'Repasar' })
    expect(result.queued).toBe(true)
    expect(store.pendingOps).toHaveLength(1)
  })

  it('completar y borrar tareas ya subidas sin red, y aplicarlo al volver', async () => {
    const store = await storeWith([{ id: 'a', title: 'A', status: 'pending' }, { id: 'b', title: 'B', status: 'pending' }])
    online = false

    expect(await store.toggleTodoStatus('a')).toMatchObject({ success: true, queued: true })
    expect(store.todos.find(t => t.id === 'a')!.status).toBe('completed')
    expect(store.unsyncedIds.has('a')).toBe(true)
    expect(await store.deleteTodo('b')).toMatchObject({ success: true, queued: true })
    expect(store.todos.map(t => t.id)).toEqual(['a'])
    expect(updateWithTags).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()

    online = true
    updateWithTags.mockResolvedValue({ id: 'a', title: 'A', status: 'completed' })
    remove.mockResolvedValue(undefined)
    await store.syncPending()

    expect(updateWithTags).toHaveBeenCalledWith('a', expect.objectContaining({ status: 'completed' }), undefined)
    expect(remove).toHaveBeenCalledWith('b')
    expect(store.pendingOps).toEqual([])
  })

  it('al recargar, los cambios pendientes se pintan encima de lo del servidor', async () => {
    const first = await storeWith([{ id: 'a', title: 'A', status: 'pending' }])
    online = false
    await first.updateTodo('a', { title: 'A editada' })

    // Otra sesión de la app (p. ej. tras cerrarla) con la red aún caída al subir
    setActivePinia(createPinia())
    useAuthStore().user = { id: 'ana' } as any
    online = true
    updateWithTags.mockRejectedValue(new TypeError('Failed to fetch'))
    const store = await storeWith([{ id: 'a', title: 'A', status: 'pending' }])
    await vi.waitFor(() => expect(updateWithTags).toHaveBeenCalled())

    expect(store.todos[0]!.title).toBe('A editada')
    expect(store.pendingOps).toHaveLength(1)
  })

  it('un cambio que el servidor rechaza se descarta; una tarea nueva rechazada se conserva', async () => {
    const store = await storeWith([{ id: 'a', title: 'A', status: 'pending' }])
    online = false
    await store.createTodo({ title: 'Nueva' })
    await store.updateTodo('a', { title: 'X' })
    online = true
    createWithTags.mockRejectedValue(new Error('violates check constraint'))
    updateWithTags.mockRejectedValue(new Error('row not found'))
    await store.syncPending()
    expect(store.pendingOps.map(op => op.kind)).toEqual(['create'])
  })

  it('editar o borrar una tarea creada sin red no llama al servidor', async () => {
    const store = useTodosStore()
    online = false
    const { data } = await store.createTodo({ title: 'Borrador' })
    await store.updateTodo(data!.id, { status: 'completed' })
    expect(store.pendingOps).toHaveLength(1)
    await store.deleteTodo(data!.id)
    expect(store.todos).toEqual([])
    expect(store.pendingOps).toEqual([])
    expect(createWithTags).not.toHaveBeenCalled()
  })
})
