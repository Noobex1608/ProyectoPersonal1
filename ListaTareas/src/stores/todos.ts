import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { useAuthStore } from './auth'
import { TodoRepository } from '@/repositories'
import type { TodoInsert, TodoUpdate, TodoWithRelations } from '../interfaces'
import { isNetworkError, isOffline, saveErrorMessage } from '@/utils/networkError'
import {
  isLocalTodoId,
  loadQueue,
  newQueuedTodo,
  saveQueue,
  toLocalTodo,
  type QueuedTodo
} from '@/utils/offlineTodos'
import { useCategoriesStore } from './categories'
import { useToast } from '@/composables/useToast'

/** Resultado de guardar una tarea; `queued`: guardada en el dispositivo, pendiente de subir. */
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

  // Tareas creadas sin conexión que esperan a subirse (ver utils/offlineTodos)
  const pendingQueue = ref<QueuedTodo[]>([])
  const syncing = ref(false)
  let queueOwner: string | null = null

  function ensureQueueLoaded(userId: string) {
    if (queueOwner === userId) return
    queueOwner = userId
    pendingQueue.value = loadQueue(userId)
  }

  function persistQueue() {
    if (queueOwner) saveQueue(queueOwner, pendingQueue.value)
  }

  function localTodos(userId: string): TodoWithRelations[] {
    const categories = useCategoriesStore().categories
    return pendingQueue.value.map(item => toLocalTodo(item, userId, categories))
  }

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
        ensureQueueLoaded(userId)
        todos.value = [...localTodos(userId), ...serverTodos]
        if (pendingQueue.value.length > 0) void syncPending()
        return { success: true, data: todos.value }
      } catch (err: any) {
        // Sin red, al menos se ven las tareas apuntadas en este dispositivo
        ensureQueueLoaded(userId)
        if (todos.value.length === 0 && pendingQueue.value.length > 0) todos.value = localTodos(userId)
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

  async function createTodo(todoData: TodoInsert & { tags?: any[] }): Promise<TodoResult> {
    if (!authStore.user) {
      loading.value = false
      return { success: false, error: 'Usuario no autenticado' }
    }

    loading.value = true
    error.value = null

    const userId = authStore.user.id
    // Separar las tags de los datos del todo
    const { tags: todoTags, ...todoInsertData } = todoData
    const tagIds = todoTags?.map(t => t.id) || []

    // Sin red no se intenta: se guarda en el dispositivo y se sube al volver la conexión
    if (isOffline()) return queueTodo(userId, todoInsertData, todoTags ?? [])

    try {
      // Crear el todo usando el repository
      const fullTodo = await repository.createWithTags(todoInsertData, userId, tagIds)
      
      // Agregar al estado local
      todos.value.unshift(fullTodo)

      return { success: true, data: fullTodo, queued: false }
    } catch (err: any) {
      if (isNetworkError(err)) return queueTodo(userId, todoInsertData, todoTags ?? [])
      error.value = saveErrorMessage(err, 'No se pudo guardar la tarea')
      console.error('Error creating todo:', err)
      return { success: false, error: error.value }
    } finally {
      loading.value = false
    }
  }

  function queueTodo(userId: string, data: TodoInsert, tags: any[]): TodoResult {
    ensureQueueLoaded(userId)
    const item = newQueuedTodo(data, tags)
    pendingQueue.value = [item, ...pendingQueue.value]
    persistQueue()
    const local = toLocalTodo(item, userId, useCategoriesStore().categories)
    todos.value.unshift(local)
    loading.value = false
    return { success: true, data: local, queued: true }
  }

  /** Cambios sobre una tarea que aún no se ha subido: se aplican a la cola. */
  function updateQueuedTodo(id: string, updates: TodoUpdate & { tags?: any[] }): TodoResult {
    const item = pendingQueue.value.find(q => q.localId === id)
    if (!item || !authStore.user) return { success: false, error: 'No se encontró la tarea' }
    const { tags, ...rest } = updates
    item.data = { ...item.data, ...rest } as TodoInsert
    if (tags) item.tags = tags
    persistQueue()
    const local = toLocalTodo(item, authStore.user.id, useCategoriesStore().categories)
    const index = todos.value.findIndex(t => t.id === id)
    if (index !== -1) todos.value[index] = local
    return { success: true, data: local, queued: true }
  }

  /** Sube las tareas creadas sin conexión, en orden. Se para al primer fallo de red. */
  async function syncPending() {
    const user = authStore.user
    if (!user || syncing.value || isOffline()) return { synced: 0 }
    ensureQueueLoaded(user.id)
    if (pendingQueue.value.length === 0) return { synced: 0 }

    syncing.value = true
    let synced = 0
    let failed = 0
    try {
      // La más antigua primero, para respetar el orden en que se apuntaron
      for (const item of [...pendingQueue.value].reverse()) {
        try {
          const saved = await repository.createWithTags(item.data, user.id, item.tags.map(t => t.id))
          const index = todos.value.findIndex(t => t.id === item.localId)
          if (index !== -1) todos.value[index] = saved
          else todos.value.unshift(saved)
          pendingQueue.value = pendingQueue.value.filter(q => q.localId !== item.localId)
          persistQueue()
          synced++
        } catch (err) {
          console.error('Error sincronizando tarea:', err)
          if (isNetworkError(err)) break
          failed++
        }
      }
    } finally {
      syncing.value = false
    }

    const toast = useToast()
    if (synced > 0) toast.success(synced === 1 ? 'Se subió la tarea que apuntaste sin conexión' : `Se subieron ${synced} tareas que apuntaste sin conexión`)
    if (failed > 0) toast.error(failed === 1 ? 'Una tarea apuntada sin conexión no se pudo subir. Se reintentará.' : `${failed} tareas apuntadas sin conexión no se pudieron subir. Se reintentará.`)
    return { synced }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => void syncPending())
  }

  async function updateTodo(id: string, updates: TodoUpdate & { tags?: any[] }): Promise<TodoResult> {
    if (isLocalTodoId(id)) return updateQueuedTodo(id, updates)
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
      error.value = saveErrorMessage(err, 'No se pudo actualizar la tarea')
      console.error('Error updating todo:', err)
      return { success: false, error: error.value }
    } finally {
      loading.value = false
    }
  }

  async function deleteTodo(id: string): Promise<TodoResult> {
    if (isLocalTodoId(id)) {
      pendingQueue.value = pendingQueue.value.filter(q => q.localId !== id)
      persistQueue()
      todos.value = todos.value.filter(t => t.id !== id)
      return { success: true }
    }
    loading.value = true
    error.value = null

    try {
      await repository.delete(id)
      todos.value = todos.value.filter(t => t.id !== id)
      return { success: true }
    } catch (err: any) {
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
    pendingQueue,
    syncing,
    fetchTodos,
    syncPending,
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
