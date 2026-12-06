import { defineStore } from 'pinia'
import { tap } from '@/utils/haptics'
import { ref, computed } from 'vue'
import { useAuthStore } from './auth'
import { TodoRepository } from '@/repositories'
import type { Category, Tag, TodoInsert, TodoUpdate, TodoWithRelations } from '../interfaces'
import { isNetworkError, isOffline, saveErrorMessage } from '@/utils/networkError'
import { isLocalId, isRetryableError, pendingIds } from '@/utils/outbox'
import {
  applyTodoOps,
  isLocalTodoId,
  loadTodoOps,
  patchTodo,
  queueTodoCreate,
  queueTodoDelete,
  queueTodoUpdate,
  saveTodoOps,
  toLocalTodo,
  type TodoOp
} from '@/utils/offlineTodos'
import { useCategoriesStore } from './categories'
import { useToast } from '@/composables/useToast'

/** Resultado de guardar una tarea; `queued`: guardado en el dispositivo, pendiente de subir. */
export interface TodoResult {
  success: boolean
  data?: TodoWithRelations
  error?: string
  queued?: boolean
}

export const useTodosStore = defineStore('todos', () => {
  const authStore = useAuthStore()
  const repository = new TodoRepository()

  const todos = ref<TodoWithRelations[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  // Cambios hechos sin conexión que esperan a subirse (ver utils/outbox)
  const pendingOps = ref<TodoOp[]>([])
  const syncing = ref(false)
  let opsOwner: string | null = null

  /** Ids de tareas con cambios sin subir, para marcarlas en la lista */
  const unsyncedIds = computed(() => pendingIds(pendingOps.value))

  function ensureOpsLoaded(userId: string) {
    if (opsOwner === userId) return
    opsOwner = userId
    pendingOps.value = loadTodoOps(userId)
  }

  function setOps(ops: TodoOp[]) {
    pendingOps.value = ops
    if (opsOwner) saveTodoOps(opsOwner, ops)
  }

  const categories = () => useCategoriesStore().categories

  // Computed
  const pendingTodos = computed(() =>
    todos.value.filter(t => t.status === 'pending')
  )

  const inProgressTodos = computed(() =>
    todos.value.filter(t => t.status === 'in_progress')
  )

  const completedTodos = computed(() =>
    todos.value.filter(t => t.status === 'completed')
  )

  const overdueTodos = computed(() =>
    todos.value.filter(t => {
      if (!t.due_date || t.status === 'completed') return false
      return new Date(t.due_date) < new Date()
    })
  )

  const todayTodos = computed(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const tomorrow = new Date(today)
    tomorrow.setDate(tomorrow.getDate() + 1)

    return todos.value.filter(t => {
      if (!t.due_date || t.status === 'completed') return false
      const dueDate = new Date(t.due_date)
      return dueDate >= today && dueDate < tomorrow
    })
  })

  // Actions
  let fetchInFlight: Promise<{ success: boolean; data?: TodoWithRelations[]; error?: string }> | null = null

  // Con silent (o si ya hay tareas en pantalla) se actualiza en segundo plano,
  // sin activar `loading`, para que la lista no se sustituya por "Cargando…"
  async function fetchTodos(options: { silent?: boolean } = {}) {
    if (!authStore.user) {
      loading.value = false
      return { success: false, error: 'Usuario no autenticado' }
    }

    // Si ya hay una petición en curso, se comparte en vez de lanzar otra
    if (fetchInFlight) return fetchInFlight

    const userId = authStore.user.id
    const showLoading = !options.silent && todos.value.length === 0
    if (showLoading) loading.value = true
    error.value = null

    fetchInFlight = (async () => {
      try {
        const serverTodos = await repository.findAllWithRelations(userId)
        ensureOpsLoaded(userId)
        // Lo del servidor, con los cambios hechos sin red encima
        todos.value = applyTodoOps(serverTodos, pendingOps.value, userId, categories())
        if (pendingOps.value.length > 0) void syncPending()
        return { success: true, data: todos.value }
      } catch (err: any) {
        // Sin red, al menos se ven los cambios hechos en este dispositivo
        ensureOpsLoaded(userId)
        if (todos.value.length === 0 && pendingOps.value.length > 0) {
          todos.value = applyTodoOps([], pendingOps.value, userId, categories())
        }
        error.value = isNetworkError(err) ? 'Sin conexión: no se pudieron cargar las tareas.' : 'No se pudieron cargar las tareas'
        console.error('Error fetching todos:', err)
        return { success: false, error: error.value }
      } finally {
        if (showLoading) loading.value = false
        fetchInFlight = null
      }
    })()

    return fetchInFlight
  }

  async function createTodo(todoData: TodoInsert & { tags?: Tag[] }): Promise<TodoResult> {
    if (!authStore.user) {
      loading.value = false
      return { success: false, error: 'Usuario no autenticado' }
    }

    const userId = authStore.user.id
    // Separar las tags de los datos del todo
    const { tags: todoTags, ...todoInsertData } = todoData
    const tagIds = todoTags?.map(t => t.id) || []

    // Sin red no se intenta: se guarda en el dispositivo y se sube al volver la conexión.
    // Tampoco si usa una categoría creada sin red que aún no está en el servidor
    if (isOffline() || isLocalId(todoInsertData.category_id ?? '')) {
      return queueCreate(userId, todoInsertData, todoTags ?? [])
    }

    loading.value = true
    error.value = null

    try {
      // Crear el todo usando el repository
      const fullTodo = await repository.createWithTags(todoInsertData, userId, tagIds)

      // Agregar al estado local
      todos.value.unshift(fullTodo)

      return { success: true, data: fullTodo, queued: false }
    } catch (err: any) {
      if (isNetworkError(err)) return queueCreate(userId, todoInsertData, todoTags ?? [])
      error.value = saveErrorMessage(err, 'No se pudo guardar la tarea')
      console.error('Error creating todo:', err)
      return { success: false, error: error.value }
    } finally {
      loading.value = false
    }
  }

  function queueCreate(userId: string, data: TodoInsert, tags: Tag[]): TodoResult {
    ensureOpsLoaded(userId)
    const { ops, op } = queueTodoCreate(pendingOps.value, data, tags)
    setOps(ops)
    const local = toLocalTodo(op, userId, categories())
    todos.value.unshift(local)
    return { success: true, data: local, queued: true }
  }

  /** Edición sin red: se aplica ya en pantalla y queda en la bandeja. */
  function queueUpdate(id: string, updates: TodoUpdate & { tags?: Tag[] }): TodoResult {
    if (!authStore.user) return { success: false, error: 'Usuario no autenticado' }
    ensureOpsLoaded(authStore.user.id)
    const { tags, ...rest } = updates
    const payload = { updates: rest as TodoUpdate, tags }
    setOps(queueTodoUpdate(pendingOps.value, id, payload))
    const index = todos.value.findIndex(t => t.id === id)
    if (index === -1) return { success: false, error: 'No se encontró la tarea' }
    const patched = patchTodo(todos.value[index]!, payload, categories())
    todos.value[index] = patched
    return { success: true, data: patched, queued: true }
  }

  function queueDelete(id: string): TodoResult {
    if (!authStore.user) return { success: false, error: 'Usuario no autenticado' }
    ensureOpsLoaded(authStore.user.id)
    setOps(queueTodoDelete(pendingOps.value, id))
    todos.value = todos.value.filter(t => t.id !== id)
    // Lo que nunca llegó a subirse se borra sin más: no hay nada pendiente
    return { success: true, queued: !isLocalTodoId(id) }
  }

  /**
   * Una categoría creada sin red ya se subió (o se borró antes de subirse):
   * las tareas que la usaban pasan a su id real (o se quedan sin categoría).
   */
  function remapCategory(fromId: string, toId: string | null, category?: Category) {
    const swap = (id: string | null | undefined) => (id === fromId ? toId : id)
    setOps(pendingOps.value.map(op => {
      if (op.kind === 'create' && op.payload.data.category_id === fromId) {
        return { ...op, payload: { ...op.payload, data: { ...op.payload.data, category_id: toId } } }
      }
      if (op.kind === 'update' && op.payload.updates.category_id === fromId) {
        return { ...op, payload: { ...op.payload, updates: { ...op.payload.updates, category_id: swap(op.payload.updates.category_id) } } }
      }
      return op
    }))
    todos.value = todos.value.map(t =>
      t.category_id === fromId ? { ...t, category_id: toId, category: toId ? category : undefined } : t
    )
  }

  /** Cambio que no puede subirse aún: usa una categoría creada sin red que no se ha subido */
  function waitsForCategory(op: TodoOp): boolean {
    const id = op.kind === 'create' ? op.payload.data.category_id : op.kind === 'update' ? op.payload.updates.category_id : null
    return !!id && isLocalId(id)
  }

  /**
   * Sube los cambios hechos sin conexión, en el orden en que se hicieron.
   * Si se cae la red o caduca la sesión, se para y se reintenta más tarde.
   */
  async function syncPending() {
    const user = authStore.user
    if (!user || syncing.value || isOffline()) return { synced: 0 }
    ensureOpsLoaded(user.id)
    if (pendingOps.value.length === 0) return { synced: 0 }

    // Primero las categorías: una tarea nueva puede usar una creada sin red
    await useCategoriesStore().syncPending()

    syncing.value = true
    let synced = 0
    let failed = 0
    try {
      for (const op of [...pendingOps.value]) {
        // Su categoría aún no está en el servidor: se espera para no romper el orden
        if (waitsForCategory(op)) break
        try {
          if (op.kind === 'create') {
            const saved = await repository.createWithTags(op.payload.data, user.id, op.payload.tags.map(t => t.id))
            const stillQueued = pendingOps.value.some(o => o.kind === 'create' && o.localId === op.localId)
            if (!stillQueued) {
              // Se borró mientras se subía: se borra también la que acaba de crearse
              setOps([...pendingOps.value, { kind: 'delete', id: saved.id }])
              synced++
              continue
            }
            const index = todos.value.findIndex(t => t.id === op.localId)
            if (index !== -1) todos.value[index] = saved
            else todos.value.unshift(saved)
            // Si se editó mientras se subía, esa edición pasa a ser de la tarea ya creada
            setOps(pendingOps.value.map(o =>
              o !== op && o.kind === 'create' && o.localId === op.localId
                ? { kind: 'update' as const, id: saved.id, payload: { updates: o.payload.data as TodoUpdate, tags: o.payload.tags } }
                : o
            ))
          } else if (op.kind === 'update') {
            const saved = await repository.updateWithTags(op.id, op.payload.updates, op.payload.tags?.map(t => t.id))
            const index = todos.value.findIndex(t => t.id === op.id)
            if (index !== -1) todos.value[index] = saved
          } else {
            await repository.delete(op.id)
          }
          synced++
        } catch (err) {
          console.error('Error sincronizando un cambio de tareas:', err)
          if (isRetryableError(err, isNetworkError)) break
          // Una tarea nueva no se descarta (se perdería); una edición o un borrado que
          // el servidor rechaza (p. ej. la tarea ya no existe) sí
          if (op.kind === 'create') continue
          failed++
        }
        setOps(pendingOps.value.filter(o => o !== op))
      }
    } finally {
      syncing.value = false
    }

    const toast = useToast()
    if (synced > 0) toast.success(synced === 1 ? 'Se subió el cambio que hiciste sin conexión' : `Se subieron ${synced} cambios que hiciste sin conexión`)
    if (failed > 0) {
      toast.error(failed === 1 ? 'Un cambio hecho sin conexión no se pudo aplicar' : `${failed} cambios hechos sin conexión no se pudieron aplicar`)
      void fetchTodos({ silent: true })
    }
    return { synced }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => void syncPending())
  }

  async function updateTodo(id: string, updates: TodoUpdate & { tags?: Tag[] }): Promise<TodoResult> {
    if (isLocalTodoId(id) || isOffline() || isLocalId(updates.category_id ?? '')) return queueUpdate(id, updates)

    loading.value = true
    error.value = null

    try {
      // Separar las tags de las actualizaciones
      const { tags: todoTags, ...todoUpdateData } = updates
      const tagIds = todoTags?.map(t => t.id)

      // Actualizar usando el repository
      const fullTodo = await repository.updateWithTags(id, todoUpdateData, tagIds)

      // Actualizar el estado local
      const index = todos.value.findIndex(t => t.id === id)
      if (index !== -1) {
        todos.value[index] = fullTodo
      }

      return { success: true, data: fullTodo }
    } catch (err: any) {
      if (isNetworkError(err)) return queueUpdate(id, updates)
      error.value = saveErrorMessage(err, 'No se pudo actualizar la tarea')
      console.error('Error updating todo:', err)
      return { success: false, error: error.value }
    } finally {
      loading.value = false
    }
  }

  async function deleteTodo(id: string): Promise<TodoResult> {
    if (isLocalTodoId(id) || isOffline()) return queueDelete(id)

    loading.value = true
    error.value = null

    try {
      await repository.delete(id)
      todos.value = todos.value.filter(t => t.id !== id)
      return { success: true }
    } catch (err: any) {
      if (isNetworkError(err)) return queueDelete(id)
      error.value = saveErrorMessage(err, 'No se pudo eliminar la tarea')
      console.error('Error deleting todo:', err)
      return { success: false, error: error.value }
    } finally {
      loading.value = false
    }
  }

  async function toggleTodoStatus(id: string) {
    const todo = todos.value.find(t => t.id === id)
    if (!todo) return

    const newStatus = todo.status === 'completed' ? 'pending' : 'completed'
    // Un toque al completarla, como en las apps nativas (solo Android)
    if (newStatus === 'completed') tap()
    const completed_at = newStatus === 'completed' ? new Date().toISOString() : null

    return updateTodo(id, { status: newStatus, completed_at })
  }

  async function addSubtask(todoId: string, title: string) {
    if (isLocalTodoId(todoId)) {
      return { data: null, error: new Error('Las subtareas se pueden añadir cuando la tarea se haya subido') }
    }
    try {
      const data = await repository.addSubtask(todoId, title)

      // Update local todo
      const todo = todos.value.find(t => t.id === todoId)
      if (todo && data) {
        if (!todo.subtasks) todo.subtasks = []
        todo.subtasks.push(data)
      }

      return { data, error: null }
    } catch (err: any) {
      return { data: null, error: err }
    }
  }

  async function toggleSubtask(subtaskId: string, completed: boolean) {
    try {
      await repository.toggleSubtask(subtaskId, completed)

      // Update local state
      for (const todo of todos.value) {
        if (todo.subtasks) {
          const subtask = todo.subtasks.find(s => s.id === subtaskId)
          if (subtask) {
            subtask.completed = completed
            break
          }
        }
      }

      return { error: null }
    } catch (err: any) {
      return { error: err }
    }
  }

  async function deleteSubtask(subtaskId: string) {
    try {
      await repository.deleteSubtask(subtaskId)

      // Update local state
      for (const todo of todos.value) {
        if (todo.subtasks) {
          todo.subtasks = todo.subtasks.filter(s => s.id !== subtaskId)
        }
      }

      return { error: null }
    } catch (err: any) {
      return { error: err }
    }
  }

  function clearError() {
    error.value = null
  }

  return {
    todos,
    loading,
    error,
    pendingTodos,
    inProgressTodos,
    completedTodos,
    overdueTodos,
    todayTodos,
    pendingOps,
    unsyncedIds,
    syncing,
    fetchTodos,
    syncPending,
    remapCategory,
    createTodo,
    updateTodo,
    deleteTodo,
    toggleTodoStatus,
    addSubtask,
    toggleSubtask,
    deleteSubtask,
    clearError
  }
})
