import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const createWithTags = vi.fn()
const findAllWithRelations = vi.fn()
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/repositories', () => {
  class Stub {}
  return {
    TodoRepository: class { createWithTags = createWithTags; findAllWithRelations = findAllWithRelations },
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

let online = true

describe('tareas creadas sin conexión', () => {
  beforeEach(() => {
    online = true
    vi.stubGlobal('navigator', { get onLine() { return online } })
    vi.stubGlobal('localStorage', memoryStorage())
    vi.spyOn(console, 'error').mockImplementation(() => {})
    createWithTags.mockReset()
    findAllWithRelations.mockReset()
    setActivePinia(createPinia())
    useAuthStore().user = { id: 'ana' } as any
  })

  it('sin red se guarda en el dispositivo y se sube al volver la conexión', async () => {
    const store = useTodosStore()
    online = false

    const result = await store.createTodo({ title: 'Entregar informe' })
    expect(result).toMatchObject({ success: true, queued: true })
    expect(createWithTags).not.toHaveBeenCalled()
    expect(store.todos[0]!.id).toMatch(/^local-/)
    expect(localStorage.getItem('apunta:pending-todos:ana')).toContain('Entregar informe')

    online = true
    createWithTags.mockResolvedValue({ id: 'srv-1', title: 'Entregar informe' })
    await store.syncPending()

    expect(createWithTags).toHaveBeenCalledWith({ title: 'Entregar informe' }, 'ana', [])
    expect(store.todos.map(t => t.id)).toEqual(['srv-1'])
    expect(store.pendingQueue).toEqual([])
    expect(localStorage.getItem('apunta:pending-todos:ana')).toBeNull()
  })

  it('si la red cae a mitad de la petición también se encola', async () => {
    const store = useTodosStore()
    createWithTags.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const result = await store.createTodo({ title: 'Repasar' })
    expect(result.queued).toBe(true)
    expect(store.pendingQueue).toHaveLength(1)
  })

  it('editar o borrar una tarea local no llama al servidor', async () => {
    const store = useTodosStore()
    online = false
    const { data } = await store.createTodo({ title: 'Borrador' })
    await store.updateTodo(data!.id, { status: 'completed' })
    expect(store.pendingQueue[0]!.data.status).toBe('completed')
    await store.deleteTodo(data!.id)
    expect(store.todos).toEqual([])
    expect(store.pendingQueue).toEqual([])
    expect(createWithTags).not.toHaveBeenCalled()
  })

  it('al cargar se muestran también las pendientes y se sincronizan', async () => {
    const store = useTodosStore()
    online = false
    await store.createTodo({ title: 'Pendiente' })
    online = true
    findAllWithRelations.mockResolvedValue([{ id: 'srv-0', title: 'Vieja' }])
    createWithTags.mockResolvedValue({ id: 'srv-2', title: 'Pendiente' })
    await store.fetchTodos()
    await vi.waitFor(() => expect(store.pendingQueue).toEqual([]))
    expect(store.todos.map(t => t.id)).toEqual(['srv-2', 'srv-0'])
  })
})
