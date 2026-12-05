import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from './auth'
import type { Expense, ExpenseInput } from '@/utils/expenses'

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

  const weeklyBudget = computed<number | null>(() => {
    const value = authStore.profile?.weekly_budget
    return value === null || value === undefined ? null : Number(value)
  })

  async function fetchRange(from: Date, to: Date) {
    if (!authStore.user) return
    loading.value = true
    error.value = null
    try {
      const { data, error: queryError } = await supabase
        .from('expenses')
        .select(SELECT)
        .eq('user_id', authStore.user.id)
        .gte('spent_at', from.toISOString())
        .lt('spent_at', to.toISOString())
        .order('spent_at', { ascending: false })
        .limit(2000)
      if (queryError) throw queryError
      expenses.value = (data ?? []).map(toExpense)
      range.value = { from: from.toISOString(), to: to.toISOString() }
    } catch (err: any) {
      error.value = err.message
      console.error('Error cargando gastos:', err)
    } finally {
      loading.value = false
    }
  }

  function inRange(expense: Expense) {
    return !!range.value && expense.spent_at >= range.value.from && expense.spent_at < range.value.to
  }

  async function createExpense(input: ExpenseInput) {
    if (!authStore.user) return { data: null, error: new Error('Usuario no autenticado') }
    try {
      const { data, error: insertError } = await supabase
        .from('expenses')
        .insert({ ...input, user_id: authStore.user.id, source: 'app' })
        .select(SELECT)
        .single()
      if (insertError) throw insertError
      const expense = toExpense(data)
      if (inRange(expense)) expenses.value = [...expenses.value, expense].sort(byDateDesc)
      return { data: expense, error: null }
    } catch (err: any) {
      console.error('Error guardando el gasto:', err)
      return { data: null, error: err }
    }
  }

  async function updateExpense(id: string, input: ExpenseInput) {
    try {
      const { data, error: updateError } = await supabase
        .from('expenses')
        .update(input)
        .eq('id', id)
        .select(SELECT)
        .single()
      if (updateError) throw updateError
      const expense = toExpense(data)
      const rest = expenses.value.filter(e => e.id !== id)
      expenses.value = (inRange(expense) ? [...rest, expense] : rest).sort(byDateDesc)
      return { data: expense, error: null }
    } catch (err: any) {
      console.error('Error actualizando el gasto:', err)
      return { data: null, error: err }
    }
  }

  async function deleteExpense(id: string) {
    try {
      const { error: deleteError } = await supabase.from('expenses').delete().eq('id', id)
      if (deleteError) throw deleteError
      expenses.value = expenses.value.filter(e => e.id !== id)
      return { error: null }
    } catch (err: any) {
      console.error('Error eliminando el gasto:', err)
      return { error: err }
    }
  }

  async function setWeeklyBudget(amount: number | null) {
    const result = await authStore.updateProfile({ weekly_budget: amount })
    return result ?? { data: null, error: new Error('Usuario no autenticado') }
  }

  return {
    expenses,
    loading,
    error,
    weeklyBudget,
    fetchRange,
    createExpense,
    updateExpense,
    deleteExpense,
    setWeeklyBudget
  }
})
