import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const repo = {
  getProfile: vi.fn(),
  updateProfile: vi.fn(),
  findAllCategories: vi.fn(),
  createCategory: vi.fn(),
  updateCategory: vi.fn(),
  deleteCategory: vi.fn(),
  createWithTags: vi.fn(),
  findAllWithRelations: vi.fn(),
}

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/repositories', () => ({
  AuthRepository: class {
    getProfile = repo.getProfile
    updateProfile = repo.updateProfile
  },
  CategoryRepository: class {
    findAll = repo.findAllCategories
    createCategory = repo.createCategory
    update = repo.updateCategory
    delete = repo.deleteCategory
  },
  TodoRepository: class {
    createWithTags = repo.createWithTags
    findAllWithRelations = repo.findAllWithRelations
  },
  TagRepository: class {},
}))

const { useAuthStore } = await import('./auth')
const { useCategoriesStore } = await import('./categories')
const { useTodosStore } = await import('./todos')

function memoryStorage() {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), data }
}

let online = true

beforeEach(() => {
  online = true
  vi.stubGlobal('navigator', { get onLine() { return online } })
  vi.stubGlobal('localStorage', memoryStorage())
  vi.spyOn(console, 'error').mockImplementation(() => {})
  Object.values(repo).forEach(fn => fn.mockReset())
  setActivePinia(createPinia())
  useAuthStore().user = { id: 'ana' } as any
})

describe('perfil sin conexión', () => {
  it('el presupuesto y el nombre se cambian sin red y se suben al volver', async () => {
    const auth = useAuthStore()
    repo.getProfile.mockResolvedValue({ id: 'ana', full_name: 'Ana', weekly_budget: 40 })
    await auth.fetchProfile()

    online = false
    expect(await auth.updateProfile({ weekly_budget: 60 })).toMatchObject({ queued: true })
    expect(await auth.updateProfile({ full_name: 'Ana P.' })).toMatchObject({ queued: true })
    expect(auth.profile).toMatchObject({ full_name: 'Ana P.', weekly_budget: 60 })
    expect(repo.updateProfile).not.toHaveBeenCalled()

    online = true
    repo.updateProfile.mockResolvedValue({ id: 'ana', full_name: 'Ana P.', weekly_budget: 60 })
    await auth.syncProfile()
    expect(repo.updateProfile).toHaveBeenCalledWith('ana', { weekly_budget: 60, full_name: 'Ana P.' })
    expect(localStorage.getItem('apunta:outbox-profile:ana')).toBeNull()
  })

  it('al abrir la app sin red usa la última copia del perfil, con lo pendiente encima', async () => {
    const auth = useAuthStore()
    repo.getProfile.mockResolvedValue({ id: 'ana', full_name: 'Ana', weekly_budget: 40 })
    await auth.fetchProfile()
    online = false
    await auth.updateProfile({ weekly_budget: 55 })

    setActivePinia(createPinia())
    const reopened = useAuthStore()
    reopened.user = { id: 'ana' } as any
    repo.getProfile.mockRejectedValue(new TypeError('Failed to fetch'))
    await reopened.fetchProfile()
    expect(reopened.profile).toMatchObject({ full_name: 'Ana', weekly_budget: 55 })
  })
})

describe('categorías sin conexión', () => {
  it('una tarea con una categoría creada sin red se sube después de ella, con su id real', async () => {
    const categories = useCategoriesStore()
    const todos = useTodosStore()
    online = false

    const { data: category } = await categories.createCategory({ name: 'Inglés', color: '#123456' })
    expect(category!.id).toMatch(/^local-/)
    await todos.createTodo({ title: 'Writing', category_id: category!.id })
    expect(todos.todos[0]!.category?.name).toBe('Inglés')

    online = true
    repo.createCategory.mockResolvedValue({ id: 'cat-srv', name: 'Inglés', color: '#123456', icon: null })
    repo.createWithTags.mockResolvedValue({ id: 'todo-srv', title: 'Writing', category_id: 'cat-srv' })
    await todos.syncPending()

    expect(repo.createCategory).toHaveBeenCalledBefore(repo.createWithTags)
    expect(repo.createWithTags).toHaveBeenCalledWith(expect.objectContaining({ category_id: 'cat-srv' }), 'ana', [])
    expect(categories.categories.map(c => c.id)).toEqual(['cat-srv'])
    expect(categories.pendingOps).toEqual([])
    expect(todos.pendingOps).toEqual([])
  })

  it('borrar una categoría que nunca se subió deja sin categoría a sus tareas pendientes', async () => {
    const categories = useCategoriesStore()
    const todos = useTodosStore()
    online = false
    const { data: category } = await categories.createCategory({ name: 'Temporal' })
    await todos.createTodo({ title: 'Algo', category_id: category!.id })

    expect(await categories.deleteCategory(category!.id)).toMatchObject({ error: null, queued: false })
    expect(categories.pendingOps).toEqual([])
    const op = todos.pendingOps[0]!
    expect(op.kind === 'create' && op.payload.data.category_id).toBeNull()
    expect(todos.todos[0]!.category_id).toBeNull()
  })

  it('editar y borrar categorías ya subidas sin red', async () => {
    const categories = useCategoriesStore()
    repo.findAllCategories.mockResolvedValue([{ id: 'a', name: 'A', color: '#000', icon: null }, { id: 'b', name: 'B', color: '#000', icon: null }])
    await categories.fetchCategories()
    online = false
    expect((await categories.updateCategory('a', { name: 'Z' })).queued).toBe(true)
    expect((await categories.deleteCategory('b')).queued).toBe(true)
    expect(categories.categories.map(c => c.name)).toEqual(['Z'])

    online = true
    repo.updateCategory.mockResolvedValue({ id: 'a', name: 'Z', color: '#000', icon: null })
    repo.deleteCategory.mockResolvedValue(undefined)
    await categories.syncPending()
    expect(repo.updateCategory).toHaveBeenCalledWith('a', { name: 'Z' })
    expect(repo.deleteCategory).toHaveBeenCalledWith('b')
    expect(categories.pendingOps).toEqual([])
  })
})
