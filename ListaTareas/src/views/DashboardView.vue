<template>
  <div class="dashboard-view">
    <NavBar />
    
    <div class="container">
      <div class="dashboard-header">
        <h1>Dashboard</h1>
        <p class="greeting">
          <span>Hola, {{ profile?.full_name || 'Usuario' }}</span>
          <HandRaisedIcon class="greeting-icon" />
        </p>
      </div>

      <WeeklySummaryCard :summary="weekly" :loading="weeklyLoading" />

      <NextUpCard
        :todo="nextUp"
        :overdue-count="overdueTodosList.length"
        :loading="loading"
        @complete="toggleTodo"
      />

      <!-- Filtro de tiempo -->
      <div class="time-filter-section">
        <div class="filter-header">
          <h2>
            <CalendarDaysIcon class="section-icon" />
            Tareas programadas
          </h2>
          <div class="time-filter">
            <button 
              v-for="filter in timeFilters" 
              :key="filter.value"
              :class="['filter-btn', { active: selectedTimeFilter === filter.value }]"
              @click="selectedTimeFilter = filter.value"
            >
              {{ filter.label }}
              <span class="filter-count">{{ getFilterCount(filter.value) }}</span>
            </button>
          </div>
        </div>

        <div v-if="loading" class="loading">Cargando...</div>
        
        <div v-else-if="filteredTodosByTime.length === 0" class="empty-state">
          <SparklesIcon class="empty-icon" />
          <p>{{ emptyMessage }}</p>
        </div>
        
        <div v-else class="todos-list">
          <TodoItem 
            v-for="todo in filteredTodosByTime" 
            :key="todo.id" 
            :todo="todo"
            @toggle="toggleTodo"
            @edit="editTodo"
            @delete="deleteTodo"
          />
        </div>
      </div>

      <!-- Las atrasadas no salen en «Hoy» ni en la semana: aparte, solo si hay -->
      <div v-if="!loading && overdueTodosList.length" class="section overdue-section">
        <div class="section-header">
          <h2>Atrasadas</h2>
          <router-link to="/todos" class="link">Ver todas →</router-link>
        </div>
        <div class="todos-list">
          <TodoItem
            v-for="todo in overdueTodosList"
            :key="todo.id"
            :todo="todo"
            @toggle="toggleTodo"
            @edit="editTodo"
            @delete="deleteTodo"
          />
        </div>
      </div>
    </div>

    <TodoForm 
      v-if="showForm" 
      :todo="selectedTodo"
      @close="closeForm"
      @submit="handleSubmit"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useAuthStore } from '../stores/auth'
import { useTodosStore } from '../stores/todos'
import { useToast } from '../composables/useToast'
import NavBar from '../components/NavBar.vue'
import TodoItem from '../components/TodoItem.vue'
import TodoForm from '../components/TodoForm.vue'
import WeeklySummaryCard from '../components/WeeklySummaryCard.vue'
import NextUpCard from '../components/NextUpCard.vue'
import { nextTodo } from '../utils/todoGroups'
import { useExpensesStore } from '../stores/expenses'
import { getPeriod } from '../utils/expenseStats'
import { buildWeeklySummary } from '../utils/weeklySummary'
import type { TodoWithRelations, TodoInsert, TodoUpdate } from '../interfaces'
import { OFFLINE_QUEUED_MESSAGE } from '../utils/networkError'
import {
  HandRaisedIcon,
  SparklesIcon,
  CalendarDaysIcon
} from '@heroicons/vue/24/outline'

const authStore = useAuthStore()
const todosStore = useTodosStore()
const expensesStore = useExpensesStore()
const { success, error, info } = useToast()

const loading = ref(false)
const showForm = ref(false)
const selectedTodo = ref<TodoWithRelations | null>(null)

// Filtros de tiempo
type TimeFilter = 'today' | 'week' | 'month'
const selectedTimeFilter = ref<TimeFilter>('today')

const timeFilters = [
  { value: 'today' as TimeFilter, label: 'Hoy' },
  { value: 'week' as TimeFilter, label: 'Esta semana' },
  { value: 'month' as TimeFilter, label: 'Este mes' }
]

const profile = computed(() => authStore.profile)
const todos = computed(() => todosStore.todos)
const overdueTodosList = computed(() => todosStore.overdueTodos)

// Lo que toca ahora (tarjeta «Lo próximo»)
const nextUp = computed(() => nextTodo(todos.value))

// Funciones para filtrar por tiempo
function getStartOfDay(date: Date): Date {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

function getEndOfDay(date: Date): Date {
  const d = new Date(date)
  d.setHours(23, 59, 59, 999)
  return d
}

function getStartOfWeek(date: Date): Date {
  const d = new Date(date)
  const day = d.getDay()
  const diff = d.getDate() - day + (day === 0 ? -6 : 1) // Lunes como inicio
  d.setDate(diff)
  d.setHours(0, 0, 0, 0)
  return d
}

function getEndOfWeek(date: Date): Date {
  const start = getStartOfWeek(date)
  const end = new Date(start)
  end.setDate(end.getDate() + 6)
  end.setHours(23, 59, 59, 999)
  return end
}

function getStartOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0)
}

function getEndOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999)
}

// Computed para tareas filtradas por tiempo
const todayTasks = computed(() => {
  const now = new Date()
  const start = getStartOfDay(now)
  const end = getEndOfDay(now)
  
  return todos.value.filter(todo => {
    if (!todo.due_date || todo.status === 'completed') return false
    const dueDate = new Date(todo.due_date)
    return dueDate >= start && dueDate <= end
  })
})

const weekTasks = computed(() => {
  const now = new Date()
  const start = getStartOfWeek(now)
  const end = getEndOfWeek(now)
  
  return todos.value.filter(todo => {
    if (!todo.due_date || todo.status === 'completed') return false
    const dueDate = new Date(todo.due_date)
    return dueDate >= start && dueDate <= end
  })
})

const monthTasks = computed(() => {
  const now = new Date()
  const start = getStartOfMonth(now)
  const end = getEndOfMonth(now)
  
  return todos.value.filter(todo => {
    if (!todo.due_date || todo.status === 'completed') return false
    const dueDate = new Date(todo.due_date)
    return dueDate >= start && dueDate <= end
  })
})

const filteredTodosByTime = computed(() => {
  switch (selectedTimeFilter.value) {
    case 'today':
      return todayTasks.value
    case 'week':
      return weekTasks.value
    case 'month':
      return monthTasks.value
    default:
      return todayTasks.value
  }
})

function getFilterCount(filter: TimeFilter): number {
  switch (filter) {
    case 'today':
      return todayTasks.value.length
    case 'week':
      return weekTasks.value.length
    case 'month':
      return monthTasks.value.length
    default:
      return 0
  }
}

const emptyMessage = computed(() => {
  switch (selectedTimeFilter.value) {
    case 'today':
      return 'No tienes tareas pendientes para hoy'
    case 'week':
      return 'No tienes tareas pendientes esta semana'
    case 'month':
      return 'No tienes tareas pendientes este mes'
    default:
      return 'No tienes tareas pendientes'
  }
})

// «Tu semana»: tareas y gastos juntos, como el resumen del domingo del bot
const weeklyLoading = ref(true)
const weekly = computed(() =>
  buildWeeklySummary({
    todos: todosStore.todos,
    expenses: expensesStore.expenses,
    budget: expensesStore.weeklyBudget,
    now: new Date()
  })
)

async function loadWeekExpenses() {
  // Esta semana y la anterior, para comparar a estas alturas
  const period = getPeriod('week', 0, new Date())
  await expensesStore.fetchRange(period.previousStart, period.end)
}

onMounted(async () => {
  // Con tareas ya cargadas se pintan al instante y se actualizan en segundo plano
  loading.value = todosStore.todos.length === 0
  weeklyLoading.value = loading.value
  try {
    await Promise.all([todosStore.fetchTodos(), loadWeekExpenses()])
  } finally {
    loading.value = false
    weeklyLoading.value = false
  }
})

async function toggleTodo(id: string) {
  try {
    const result = await todosStore.toggleTodoStatus(id)
    if (result?.error) {
      console.error('Error toggling todo:', result.error)
      error('Error al actualizar la tarea')
    } else if (result?.queued) {
      info(OFFLINE_QUEUED_MESSAGE)
    } else {
      success('Tarea actualizada')
    }
  } catch (err) {
    console.error('Error en toggleTodo:', err)
    error('Error inesperado')
  }
}

function editTodo(todo: TodoWithRelations) {
  selectedTodo.value = todo
  showForm.value = true
}

async function deleteTodo(id: string) {
  if (!confirm('¿Estás seguro de eliminar esta tarea?')) return
  
  try {
    const result = await todosStore.deleteTodo(id)
    if (result.error) {
      console.error('Error deleting todo:', result.error)
      error('Error al eliminar la tarea')
    } else if (result.queued) {
      info(OFFLINE_QUEUED_MESSAGE)
    } else {
      success('Tarea eliminada')
    }
  } catch (err) {
    console.error('Error en deleteTodo:', err)
    error('Error inesperado')
  }
}

async function handleSubmit(data: TodoInsert | TodoUpdate) {
  try {
    if (selectedTodo.value) {
      const result = await todosStore.updateTodo(selectedTodo.value.id, data as TodoUpdate)
      if (result?.error) {
        console.error('Error updating todo:', result.error)
        error('Error al actualizar la tarea')
      } else {
        if (result?.queued) info(OFFLINE_QUEUED_MESSAGE)
        else success('Tarea actualizada')
        closeForm()
      }
    }
  } catch (err) {
    console.error('Error en handleSubmit:', err)
    error('Error inesperado')
  }
}

function closeForm() {
  showForm.value = false
  selectedTodo.value = null
}
</script>

<style scoped>
.dashboard-view {
  min-height: 100vh;
  background: var(--color-gray-50);
}

.container {
  max-width: 1200px;
  margin: 0 auto;
  padding: 2rem;
}

.dashboard-header {
  margin-bottom: 2rem;
}

.dashboard-header h1 {
  margin: 0 0 0.5rem 0;
  font-size: 2rem;
  color: var(--color-gray-900);
}

.dashboard-header p {
  margin: 0;
  font-size: 1.125rem;
  color: var(--color-gray-500);
}

.greeting {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.greeting-icon {
  width: 1.5rem;
  height: 1.5rem;
  color: var(--color-sandy);
}

/* Time Filter Section */
.time-filter-section {
  background: var(--color-surface);
  border-radius: 12px;
  padding: 1.5rem;
  margin-bottom: 2rem;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.filter-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.5rem;
  padding-bottom: 1rem;
  border-bottom: 2px solid var(--color-line);
  flex-wrap: wrap;
  gap: 1rem;
}

.filter-header h2 {
  margin: 0;
  font-size: 1.5rem;
  color: var(--color-gray-900);
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.section-icon {
  width: 1.5rem;
  height: 1.5rem;
  color: var(--color-primary);
}

.time-filter {
  display: flex;
  gap: 0.5rem;
  background: var(--color-surface-muted);
  padding: 0.25rem;
  border-radius: 8px;
}

.filter-btn {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  border: none;
  background: transparent;
  color: var(--color-gray-500);
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  border-radius: 6px;
  transition: all 0.2s;
}

.filter-btn:hover {
  color: var(--color-gray-700);
  background: var(--color-line);
}

.filter-btn.active {
  background: var(--color-surface);
  color: var(--color-primary-ink);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.filter-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.5rem;
  height: 1.5rem;
  padding: 0 0.4rem;
  font-size: 0.75rem;
  font-weight: 600;
  background: var(--color-line);
  border-radius: 9999px;
}

.filter-btn.active .filter-count {
  background: var(--color-primary-wash);
  color: var(--color-primary-ink);
}

.section {
  background: var(--color-surface);
  border-radius: 12px;
  padding: 1.5rem;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.overdue-section {
  margin-top: 2rem;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.5rem;
  padding-bottom: 1rem;
  border-bottom: 2px solid var(--color-line);
}

.section-header h2 {
  margin: 0;
  font-size: 1.5rem;
  color: var(--color-gray-900);
}

.link {
  color: var(--color-primary-ink);
  text-decoration: none;
  font-weight: 500;
}

.link:hover {
  text-decoration: underline;
}

.todos-list {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.loading, .empty-state {
  text-align: center;
  padding: 2rem;
  color: var(--color-gray-500);
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
}

.empty-icon {
  width: 3rem;
  height: 3rem;
  color: var(--color-primary);
  opacity: 0.6;
}

.empty-state p {
  font-size: 1.125rem;
}

@media (max-width: 640px) {
  .container {
    padding: 1rem;
  }

  .filter-header {
    flex-direction: column;
    align-items: flex-start;
  }

  .time-filter {
    width: 100%;
    justify-content: space-between;
  }

  .filter-btn {
    flex: 1;
    justify-content: center;
    padding: 0.5rem 0.5rem;
    font-size: 0.75rem;
  }
}
</style>
