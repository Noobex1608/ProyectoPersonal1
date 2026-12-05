import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from './auth'
import type { Expense, ExpenseInput } from '@/utils/expenses'
import { isNetworkError, isOffline } from '@/utils/networkError'
import { isLocalId, isRetryableError, pendingIds } from '@/utils/outbox'
import {
  applyExpenseOps,
  loadExpenseOps,
  queueExpenseCreate,
  queueExpenseDelete,
  queueExpenseUpdate,
  saveExpenseOps,
  toLocalExpense,
  type ExpenseOp
} from '@/utils/offlineExpenses'
import { useToast } from '@/composables/useToast'

const SELECT = 'id, user_id, amount, category, description, spent_at, source, created_at'

// numeric llega de Postgres como texto: se pasa a número una sola vez aquí
function toExpense(row: Record<string, unknown>): Expense {
  return { ...(row as unknown as Expense), amount: Number(row.amount) }
}

function byDateDesc(a: Expense, b: Expense) {
  return b.spent_at.localeCompare(a.spent_at)
}

export const useExpensesStore = defineStore('expenses', () => {
  const authStore = useAuthStore()

  const expenses = ref<Expense[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)
  // Rango cargado: [from, to)
  const range = ref<{ from: string; to: string } | null>(null)

  // Gastos apuntados, editados o borrados sin conexión (ver utils/outbox)
  const pendingOps = ref<ExpenseOp[]>([])
  const syncing = ref(false)
  let opsOwner: string | null = null

  /** Ids de gastos con cambios sin subir, para marcarlos en la lista */
  const unsyncedIds = computed(() => pendingIds(pendingOps.value))

  function ensureOpsLoaded(userId: string) {
    if (opsOwner === userId) return
    opsOwner = userId
    pendingOps.value = loadExpenseOps(userId)
  }

  function setOps(ops: ExpenseOp[]) {
    pendingOps.value = ops
    if (opsOwner) saveExpenseOps(opsOwner, ops)
  }

  const weeklyBudget = computed<number | null>(() => {
    const value = authStore.profile?.weekly_budget
    return value === null || value === undefined ? null : Number(value)
  })

  async function fetchRange(from: Date, to: Date) {
    if (!authStore.user) return
    const userId = authStore.user.id
    ensureOpsLoaded(userId)
    loading.value = true
    error.value = null
    const nextRange = { from: from.toISOString(), to: to.toISOString() }
    try {
      const { data, error: queryError } = await supabase
        .from('expenses')
        .select(SELECT)
        .eq('user_id', userId)
        .gte('spent_at', nextRange.from)
        .lt('spent_at', nextRange.to)
        .order('spent_at', { ascending: false })
        .limit(2000)
      if (queryError) throw queryError
      range.value = nextRange
      // Lo del servidor, con los cambios hechos sin red encima
      expenses.value = applyExpenseOps((data ?? []).map(toExpense), pendingOps.value, userId, nextRange)
      if (pendingOps.value.length > 0) void syncPending()
    } catch (err: any) {
      // Sin red, al menos se ven los gastos apuntados en este dispositivo
      range.value = nextRange
      expenses.value = applyExpenseOps(expenses.value.filter(e => !isLocalId(e.id)), pendingOps.value, userId, nextRange)
      error.value = isNetworkError(err) ? 'Sin conexión: no se pudieron cargar los gastos.' : 'No se pudieron cargar los gastos'
      console.error('Error cargando gastos:', err)
    } finally {
      loading.value = false
    }
  }

  function inRange(expense: Expense) {
    return !!range.value && expense.spent_at >= range.value.from && expense.spent_at < range.value.to
  }

  function showInList(expense: Expense, replacing?: string) {
    const rest = expenses.value.filter(e => e.id !== (replacing ?? expense.id))
    expenses.value = (inRange(expense) ? [...rest, expense] : rest).sort(byDateDesc)
  }

  function queueCreate(userId: string, input: ExpenseInput) {
    const { ops, op } = queueExpenseCreate(pendingOps.value, input)
    setOps(ops)
    const local = toLocalExpense(op, userId)
    showInList(local)
    return { data: local, error: null, queued: true }
  }

  function queueUpdate(id: string, input: ExpenseInput) {
    setOps(queueExpenseUpdate(pendingOps.value, id, input))
    const current = expenses.value.find(e => e.id === id)
    if (!current) return { data: null, error: new Error('No se encontró el gasto'), queued: true }
    const patched = { ...current, ...input }
    showInList(patched)
    return { data: patched, error: null, queued: true }
  }

  function queueDelete(id: string) {
    setOps(queueExpenseDelete(pendingOps.value, id))
    expenses.value = expenses.value.filter(e => e.id !== id)
    return { error: null, queued: !isLocalId(id) }
  }

  async function createExpense(input: ExpenseInput) {
    if (!authStore.user) return { data: null, error: new Error('Usuario no autenticado'), queued: false }
    const userId = authStore.user.id
    ensureOpsLoaded(userId)
    // Sin red se guarda en el dispositivo y se sube al volver la conexión
    if (isOffline()) return queueCreate(userId, input)
    try {
      const { data, error: insertError } = await supabase
        .from('expenses')
        .insert({ ...input, user_id: userId, source: 'app' })
        .select(SELECT)
        .single()
      if (insertError) throw insertError
      const expense = toExpense(data)
      showInList(expense)
      return { data: expense, error: null, queued: false }
    } catch (err: any) {
      if (isNetworkError(err)) return queueCreate(userId, input)
      console.error('Error guardando el gasto:', err)
      return { data: null, error: err, queued: false }
    }
  }

  async function updateExpense(id: string, input: ExpenseInput) {
    if (!authStore.user) return { data: null, error: new Error('Usuario no autenticado'), queued: false }
    ensureOpsLoaded(authStore.user.id)
    if (isLocalId(id) || isOffline()) return queueUpdate(id, input)
    try {
      const { data, error: updateError } = await supabase
        .from('expenses')
        .update(input)
        .eq('id', id)
        .select(SELECT)
        .single()
      if (updateError) throw updateError
      const expense = toExpense(data)
      showInList(expense)
      return { data: expense, error: null, queued: false }
    } catch (err: any) {
      if (isNetworkError(err)) return queueUpdate(id, input)
      console.error('Error actualizando el gasto:', err)
      return { data: null, error: err, queued: false }
    }
  }

  async function deleteExpense(id: string) {
    if (!authStore.user) return { error: new Error('Usuario no autenticado'), queued: false }
    ensureOpsLoaded(authStore.user.id)
    if (isLocalId(id) || isOffline()) return queueDelete(id)
    try {
      const { error: deleteError } = await supabase.from('expenses').delete().eq('id', id)
      if (deleteError) throw deleteError
      expenses.value = expenses.value.filter(e => e.id !== id)
      return { error: null, queued: false }
    } catch (err: any) {
      if (isNetworkError(err)) return queueDelete(id)
      console.error('Error eliminando el gasto:', err)
      return { error: err, queued: false }
    }
  }

  /**
   * Sube los cambios de gastos hechos sin conexión, en orden. Si se cae la red o
   * caduca la sesión, se para y se reintenta más tarde.
   */
  async function syncPending() {
    const user = authStore.user
    if (!user || syncing.value || isOffline()) return { synced: 0 }
    ensureOpsLoaded(user.id)
    if (pendingOps.value.length === 0) return { synced: 0 }

    syncing.value = true
    let synced = 0
    let failed = 0
    try {
      for (const op of [...pendingOps.value]) {
        try {
          if (op.kind === 'create') {
            const { data, error: insertError } = await supabase
              .from('expenses')
              .insert({ ...op.payload, user_id: user.id, source: 'app' })
              .select(SELECT)
              .single()
            if (insertError) throw insertError
            const saved = toExpense(data)
            const latest = pendingOps.value.find((o): o is typeof op => o.kind === 'create' && o.localId === op.localId)
            if (!latest) {
              // Se borró mientras se subía
              setOps([...pendingOps.value, { kind: 'delete', id: saved.id }])
            } else {
              if (latest !== op) {
                // Se editó mientras se subía: esa edición pasa al gasto ya creado
                setOps(pendingOps.value.map(o => (o === latest ? { kind: 'update' as const, id: saved.id, payload: latest.payload } : o)))
              }
              showInList(saved, op.localId)
            }
          } else if (op.kind === 'update') {
            const { data, error: updateError } = await supabase
              .from('expenses')
              .update(op.payload)
              .eq('id', op.id)
              .select(SELECT)
              .single()
            if (updateError) throw updateError
            showInList(toExpense(data))
          } else {
            const { error: deleteError } = await supabase.from('expenses').delete().eq('id', op.id)
            if (deleteError) throw deleteError
          }
          synced++
        } catch (err) {
          console.error('Error sincronizando un gasto:', err)
          if (isRetryableError(err, isNetworkError)) break
          // Un gasto nuevo no se descarta; una edición o un borrado rechazados sí
          if (op.kind === 'create') continue
          failed++
        }
        setOps(pendingOps.value.filter(o => o !== op))
      }
    } finally {
      syncing.value = false
    }

    const toast = useToast()
    if (synced > 0) toast.success(synced === 1 ? 'Se subió el gasto que apuntaste sin conexión' : `Se subieron ${synced} cambios de gastos hechos sin conexión`)
    if (failed > 0) toast.error(failed === 1 ? 'Un cambio de gastos hecho sin conexión no se pudo aplicar' : `${failed} cambios de gastos hechos sin conexión no se pudieron aplicar`)
    return { synced }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => void syncPending())
  }

  async function setWeeklyBudget(amount: number | null) {
    const result = await authStore.updateProfile({ weekly_budget: amount })
    return result ?? { data: null, error: new Error('Usuario no autenticado'), queued: false }
  }

  return {
    expenses,
    loading,
    error,
    weeklyBudget,
    pendingOps,
    unsyncedIds,
    syncing,
    fetchRange,
    syncPending,
    createExpense,
    updateExpense,
    deleteExpense,
    setWeeklyBudget
  }
})
