import { ref } from 'vue'
import { format } from 'date-fns'
import { supabase } from '@/lib/supabase'
import { TodoRepository } from '@/repositories'
import { useAuthStore } from '@/stores/auth'
import { downloadText, expensesCsv, todosCsv, type ExportExpense } from '@/utils/exportCsv'

/** Descargar todas las tareas o todos los gastos de la cuenta en CSV (perfil). */

const PAGE = 1000

async function allExpenses(userId: string): Promise<ExportExpense[]> {
  const rows: ExportExpense[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('expenses')
      .select('amount, category, description, spent_at, source')
      .eq('user_id', userId)
      .order('spent_at', { ascending: false })
      .range(from, from + PAGE - 1)
    if (error) throw error
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE) return rows
  }
}

export function useDataExport() {
  const authStore = useAuthStore()
  const busy = ref<'todos' | 'expenses' | null>(null)

  const stamp = () => format(new Date(), 'yyyy-MM-dd')

  async function exportTodos() {
    const userId = authStore.user?.id
    if (!userId) throw new Error('Usuario no autenticado')
    busy.value = 'todos'
    try {
      const todos = await new TodoRepository().findAllWithRelations(userId)
      downloadText(todosCsv(todos), `apunta-tareas-${stamp()}.csv`)
      return todos.length
    } finally {
      busy.value = null
    }
  }

  async function exportExpenses() {
    const userId = authStore.user?.id
    if (!userId) throw new Error('Usuario no autenticado')
    busy.value = 'expenses'
    try {
      const expenses = await allExpenses(userId)
      downloadText(expensesCsv(expenses), `apunta-gastos-${stamp()}.csv`)
      return expenses.length
    } finally {
      busy.value = null
    }
  }

  return { busy, exportTodos, exportExpenses }
}
