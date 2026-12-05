import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { useAuthStore } from './auth'
import { useTodosStore } from './todos'
import { CategoryRepository } from '@/repositories'
import type { Category, CategoryInsert, CategoryUpdate } from '../interfaces'
import { isNetworkError, isOffline } from '@/utils/networkError'
import { isLocalId, isRetryableError, pendingIds } from '@/utils/outbox'
import {
  applyCategoryOps,
  loadCategoryOps,
  queueCategoryCreate,
  queueCategoryDelete,
  queueCategoryUpdate,
  saveCategoryOps,
  toLocalCategory,
  type CategoryOp
} from '@/utils/offlineCategories'
import { useToast } from '@/composables/useToast'

const byName = (a: Category, b: Category) => a.name.localeCompare(b.name)

export const useCategoriesStore = defineStore('categories', () => {
  const authStore = useAuthStore()
  const repository = new CategoryRepository()

  const categories = ref<Category[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  // Cambios hechos sin conexión que esperan a subirse (ver utils/outbox)
  const pendingOps = ref<CategoryOp[]>([])
  const syncing = ref(false)
  let opsOwner: string | null = null
  let syncInFlight: Promise<{ synced: number }> | null = null

  /** Ids de categorías con cambios sin subir, para marcarlas */
  const unsyncedIds = computed(() => pendingIds(pendingOps.value))

  function ensureOpsLoaded(userId: string) {
    if (opsOwner === userId) return
    opsOwner = userId
    pendingOps.value = loadCategoryOps(userId)
  }

  function setOps(ops: CategoryOp[]) {
    pendingOps.value = ops
    if (opsOwner) saveCategoryOps(opsOwner, ops)
  }

  async function fetchCategories() {
    if (!authStore.user) {
      loading.value = false
      return
    }

    const userId = authStore.user.id
    ensureOpsLoaded(userId)
    loading.value = true
    error.value = null

    try {
      const serverCategories = await repository.findAll(userId)
      // Lo del servidor, con los cambios hechos sin red encima
      categories.value = applyCategoryOps(serverCategories, pendingOps.value, userId)
      if (pendingOps.value.length > 0) void syncPending()
    } catch (err: any) {
      // Sin red, al menos se ven las categorías creadas en este dispositivo
      if (categories.value.length === 0) categories.value = applyCategoryOps([], pendingOps.value, userId)
      error.value = isNetworkError(err) ? 'Sin conexión: no se pudieron cargar las categorías.' : 'No se pudieron cargar las categorías'
      console.error('Error fetching categories:', err)
    } finally {
      loading.value = false
    }
  }

  function queueCreate(userId: string, payload: Omit<CategoryInsert, 'user_id'>) {
    const { ops, op } = queueCategoryCreate(pendingOps.value, payload)
    setOps(ops)
    const local = toLocalCategory(op, userId)
    categories.value = [...categories.value, local].sort(byName)
    return { data: local, error: null, queued: true }
  }

  function queueUpdate(id: string, updates: CategoryUpdate) {
    setOps(queueCategoryUpdate(pendingOps.value, id, updates))
    const index = categories.value.findIndex(c => c.id === id)
    if (index === -1) return { data: null, error: new Error('No se encontró la categoría'), queued: true }
    const patched = { ...categories.value[index]!, ...updates } as Category
    categories.value[index] = patched
    categories.value.sort(byName)
    return { data: patched, error: null, queued: true }
  }

  function queueDelete(id: string) {
    setOps(queueCategoryDelete(pendingOps.value, id))
    categories.value = categories.value.filter(c => c.id !== id)
    // Las tareas pendientes de subir que la usaban se quedan sin categoría
    if (isLocalId(id)) useTodosStore().remapCategory(id, null)
    return { error: null, queued: !isLocalId(id) }
  }

  async function createCategory(categoryData: Omit<CategoryInsert, 'user_id'>) {
    if (!authStore.user) {
      loading.value = false
      return { data: null, error: new Error('Usuario no autenticado'), queued: false }
    }

    const userId = authStore.user.id
    ensureOpsLoaded(userId)
    if (isOffline()) return queueCreate(userId, categoryData)

    loading.value = true
    error.value = null

    try {
      const data = await repository.createCategory(categoryData, userId)
      categories.value.push(data)
      categories.value.sort(byName)
      return { data, error: null, queued: false }
    } catch (err: any) {
      if (isNetworkError(err)) return queueCreate(userId, categoryData)
      error.value = err.message
      console.error('Error creating category:', err)
      return { data: null, error: err, queued: false }
    } finally {
      loading.value = false
    }
  }

  async function updateCategory(id: string, updates: CategoryUpdate) {
    if (authStore.user) ensureOpsLoaded(authStore.user.id)
    if (isLocalId(id) || isOffline()) return queueUpdate(id, updates)

    loading.value = true
    error.value = null

    try {
      const data = await repository.update(id, updates)
      const index = categories.value.findIndex(c => c.id === id)
      if (index !== -1) {
        categories.value[index] = data
        categories.value.sort(byName)
      }
      return { data, error: null, queued: false }
    } catch (err: any) {
      if (isNetworkError(err)) return queueUpdate(id, updates)
      error.value = err.message
      console.error('Error updating category:', err)
      return { data: null, error: err, queued: false }
    } finally {
      loading.value = false
    }
  }

  async function deleteCategory(id: string) {
    if (authStore.user) ensureOpsLoaded(authStore.user.id)
    if (isLocalId(id) || isOffline()) return queueDelete(id)

    loading.value = true
    error.value = null

    try {
      await repository.delete(id)
      categories.value = categories.value.filter(c => c.id !== id)
      return { error: null, queued: false }
    } catch (err: any) {
      if (isNetworkError(err)) return queueDelete(id)
      error.value = err.message
      console.error('Error deleting category:', err)
      return { error: err, queued: false }
    } finally {
      loading.value = false
    }
  }

  /**
   * Sube los cambios de categorías hechos sin conexión, en orden. Las tareas que
   * usaban una categoría creada sin red pasan a su id real. Las tareas esperan a
   * esto antes de subirse (ver syncPending en stores/todos).
   */
  function syncPending() {
    if (!syncInFlight) syncInFlight = doSync().finally(() => (syncInFlight = null))
    return syncInFlight
  }

  async function doSync() {
    const user = authStore.user
    if (!user || isOffline()) return { synced: 0 }
    ensureOpsLoaded(user.id)
    if (pendingOps.value.length === 0) return { synced: 0 }

    syncing.value = true
    let synced = 0
    let failed = 0
    try {
      for (const op of [...pendingOps.value]) {
        try {
          if (op.kind === 'create') {
            const saved = await repository.createCategory(op.payload, user.id)
            const latest = pendingOps.value.find((o): o is typeof op => o.kind === 'create' && o.localId === op.localId)
            if (!latest) {
              // Se borró mientras se subía
              setOps([...pendingOps.value, { kind: 'delete', id: saved.id }])
            } else {
              if (latest !== op) {
                setOps(pendingOps.value.map(o => (o === latest ? { kind: 'update' as const, id: saved.id, payload: latest.payload } : o)))
              }
              categories.value = categories.value.map(c => (c.id === op.localId ? saved : c)).sort(byName)
              useTodosStore().remapCategory(op.localId, saved.id, saved)
            }
          } else if (op.kind === 'update') {
            const saved = await repository.update(op.id, op.payload)
            categories.value = categories.value.map(c => (c.id === op.id ? saved : c)).sort(byName)
          } else {
            await repository.delete(op.id)
          }
          synced++
        } catch (err) {
          console.error('Error sincronizando una categoría:', err)
          if (isRetryableError(err, isNetworkError)) break
          if (op.kind === 'create') continue
          failed++
        }
        setOps(pendingOps.value.filter(o => o !== op))
      }
    } finally {
      syncing.value = false
    }

    const toast = useToast()
    if (synced > 0) toast.success(synced === 1 ? 'Se subió el cambio de categorías hecho sin conexión' : `Se subieron ${synced} cambios de categorías hechos sin conexión`)
    if (failed > 0) {
      toast.error(failed === 1 ? 'Un cambio de categorías hecho sin conexión no se pudo aplicar' : `${failed} cambios de categorías hechos sin conexión no se pudieron aplicar`)
      void fetchCategories()
    }
    return { synced }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => void syncPending())
  }

  function clearError() {
    error.value = null
  }

  return {
    categories,
    loading,
    error,
    pendingOps,
    unsyncedIds,
    syncing,
    fetchCategories,
    syncPending,
    createCategory,
    updateCategory,
    deleteCategory,
    clearError
  }
})
