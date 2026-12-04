<template>
  <div class="todos-view">
    <NavBar />
    <ChatBot />

    <div class="layout">
      <main class="main">
        <header class="page-header">
          <div class="page-heading">
            <h1>Mis tareas</h1>
            <p class="page-summary">{{ summary }}</p>
          </div>
          <div class="page-actions">
            <button type="button" class="btn-ghost ai-trigger" @click="aiPanel?.openMenu()">
              <SparklesIcon class="btn-icon" aria-hidden="true" />
              Asistente IA
            </button>
            <button type="button" class="btn-primary" @click="openCreateForm">
              <PlusIcon class="btn-icon" aria-hidden="true" />
              Nueva tarea
            </button>
          </div>
        </header>

        <form class="quick-add" @submit.prevent="quickAdd">
          <label for="quick-add-title" class="visually-hidden">Apunta una tarea</label>
          <input
            id="quick-add-title"
            v-model="quickTitle"
            type="text"
            class="quick-input"
            placeholder="Apunta una tarea y pulsa Enter"
            maxlength="200"
            autocomplete="off"
          />
          <label for="quick-add-when" class="visually-hidden">Para cuándo</label>
          <select id="quick-add-when" v-model="quickWhen" class="quick-when">
            <option value="none">Sin fecha</option>
            <option value="today">Hoy</option>
            <option value="tomorrow">Mañana</option>
          </select>
          <button type="submit" class="btn-secondary quick-submit" :disabled="!quickTitle.trim() || quickSaving">
            {{ quickSaving ? 'Añadiendo…' : 'Añadir' }}
          </button>
        </form>

        <div class="toolbar">
          <div class="tabs" role="tablist" aria-label="Filtrar tareas">
            <button
              v-for="tab in tabs"
              :key="tab.value"
              type="button"
              role="tab"
              class="tab"
              :class="{ active: currentTab === tab.value }"
              :aria-selected="currentTab === tab.value"
              @click="currentTab = tab.value"
            >
              {{ tab.label }}
              <span class="tab-count">{{ tab.count }}</span>
            </button>
          </div>

          <div class="search">
            <MagnifyingGlassIcon class="search-icon" aria-hidden="true" />
            <label for="task-search" class="visually-hidden">Buscar tareas</label>
            <input id="task-search" v-model="searchQuery" type="search" placeholder="Buscar" />
          </div>
        </div>

        <div v-if="categoryFilter" class="filter-bar">
          <span class="filter-label">Mostrando</span>
          <span class="filter-chip">
            <span
              v-if="filterCategory"
              class="filter-dot"
              :style="{ backgroundColor: filterCategory.color }"
              aria-hidden="true"
            ></span>
            {{ filterCategory ? filterCategory.name : 'Sin categoría' }}
            <button type="button" class="filter-clear" aria-label="Quitar el filtro de categoría" @click="clearCategoryFilter">
              <XMarkIcon aria-hidden="true" />
            </button>
          </span>
        </div>

        <section class="sheet" aria-live="polite" :aria-busy="showSkeleton">
          <!-- Primera carga: filas de esqueleto en lugar de un spinner -->
          <ul v-if="showSkeleton" class="skeleton" aria-label="Cargando tareas">
            <li v-for="n in 5" :key="n" class="skeleton-row">
              <span class="sk-dot"></span>
              <span class="sk-line" :style="{ width: `${40 + ((n * 17) % 40)}%` }"></span>
              <span class="sk-num"></span>
            </li>
          </ul>

          <div v-else-if="groups.length === 0" class="empty">
            <component :is="emptyState.icon" class="empty-icon" aria-hidden="true" />
            <p class="empty-title">{{ emptyState.title }}</p>
            <p class="empty-text">{{ emptyState.text }}</p>
            <button v-if="emptyState.action" type="button" class="btn-secondary" @click="emptyState.action.run">
              {{ emptyState.action.label }}
            </button>
          </div>

          <template v-else>
            <div
              v-if="currentTab === 'done' && completedCount > 0 && !categoryFilter"
              class="done-bar"
            >
              <span>{{ completedCount }} {{ completedCount === 1 ? 'tarea hecha' : 'tareas hechas' }}</span>
              <button type="button" class="btn-text-danger" @click="showDeleteCompletedModal = true">
                <TrashIcon class="btn-icon" aria-hidden="true" />
                Eliminar las completadas
              </button>
            </div>

            <!-- El riel: cada grupo cuelga de su día -->
            <section
              v-for="group in groups"
              :key="group.key"
              class="day"
              :class="`day--${group.tone}`"
              :aria-labelledby="`day-${group.key}`"
            >
              <div class="rail">
                <span class="rail-node" aria-hidden="true"></span>
                <h2 :id="`day-${group.key}`" class="rail-label">{{ group.label }}</h2>
                <p v-if="group.sublabel" class="rail-sub">{{ group.sublabel }}</p>
              </div>
              <TransitionGroup tag="ul" name="row" class="rows">
                <TaskRow
                  v-for="todo in group.items"
                  :key="todo.id"
                  :todo="todo"
                  @toggle="toggleTodo"
                  @edit="editTodo"
                  @delete="deleteTodo"
                />
              </TransitionGroup>
            </section>
          </template>
        </section>
      </main>

      <div class="side">
        <AIAssistantPanel ref="aiPanel" />
      </div>
    </div>

    <TodoForm
      v-if="showForm"
      :todo="selectedTodo"
      @close="closeForm"
      @submit="handleSubmit"
    />

    <!-- Confirmar eliminación de una tarea -->
    <Teleport to="body">
      <div v-if="showDeleteModal" class="modal-overlay" @click.self="closeDeleteModal">
        <div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-title">
          <h3 id="delete-title">¿Eliminar esta tarea?</h3>
          <p v-if="todoToDeleteTitle" class="modal-subject">«{{ todoToDeleteTitle }}»</p>
          <p class="modal-text">Se borrará con sus subtareas. No se puede deshacer.</p>
          <div class="modal-actions">
            <button type="button" class="btn-ghost" @click="closeDeleteModal">Cancelar</button>
            <button type="button" class="btn-danger" @click="confirmDelete">Eliminar</button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- Confirmar eliminación de las completadas -->
    <Teleport to="body">
      <div v-if="showDeleteCompletedModal" class="modal-overlay" @click.self="showDeleteCompletedModal = false">
        <div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-done-title">
          <h3 id="delete-done-title">¿Eliminar {{ completedCount }} {{ completedCount === 1 ? 'tarea completada' : 'tareas completadas' }}?</h3>
          <p class="modal-text">Se borrarán con sus subtareas. No se puede deshacer.</p>
          <div class="modal-actions">
            <button type="button" class="btn-ghost" @click="showDeleteCompletedModal = false">Cancelar</button>
            <button type="button" class="btn-danger" @click="deleteCompletedTodos">Eliminar todas</button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { addDays, differenceInCalendarDays, endOfDay, format } from 'date-fns'
import { es } from 'date-fns/locale'
import {
  PlusIcon,
  MagnifyingGlassIcon,
  ClipboardDocumentListIcon,
  CheckBadgeIcon,
  TrashIcon,
  SparklesIcon,
  XMarkIcon,
  TagIcon
} from '@heroicons/vue/24/outline'
import { useRoute, useRouter } from 'vue-router'
import { useTodosStore } from '../stores/todos'
import { useCategoriesStore } from '../stores/categories'
import { useToast } from '../composables/useToast'
import NavBar from '../components/NavBar.vue'
import TaskRow from '../components/TaskRow.vue'
import TodoForm from '../components/TodoForm.vue'
import ChatBot from '../components/ChatBot.vue'
import AIAssistantPanel from '../components/AIAssistantPanel.vue'
import type { TodoWithRelations, TodoInsert, TodoUpdate, Priority } from '../interfaces'

type Tab = 'open' | 'in_progress' | 'done'
type Tone = 'overdue' | 'today' | 'soon' | 'later' | 'none' | 'done'

interface Group {
  key: string
  label: string
  sublabel?: string
  tone: Tone
  order: number
  items: TodoWithRelations[]
}

const todosStore = useTodosStore()
const categoriesStore = useCategoriesStore()
const route = useRoute()
const router = useRouter()
const { success, error } = useToast()

const aiPanel = ref<InstanceType<typeof AIAssistantPanel> | null>(null)
const showForm = ref(false)
const selectedTodo = ref<TodoWithRelations | null>(null)
const currentTab = ref<Tab>('open')
const searchQuery = ref('')

const showDeleteModal = ref(false)
const todoToDelete = ref<string | null>(null)
const showDeleteCompletedModal = ref(false)

const quickTitle = ref('')
const quickWhen = ref<'none' | 'today' | 'tomorrow'>('none')
const quickSaving = ref(false)

const showSkeleton = computed(() => todosStore.loading && todosStore.todos.length === 0)

// Filtro por categoría desde la URL (?category=<id> o ?category=none)
const categoryFilter = computed(() => {
  const value = route.query.category
  return typeof value === 'string' && value ? value : null
})

const filterCategory = computed(() => {
  const id = categoryFilter.value
  if (!id || id === 'none') return null
  return (
    categoriesStore.categories.find(c => c.id === id) ??
    todosStore.todos.find(t => t.category_id === id)?.category ??
    null
  )
})

const scopedTodos = computed(() => {
  const id = categoryFilter.value
  if (!id) return todosStore.todos
  return todosStore.todos.filter(t => (id === 'none' ? !t.category_id : t.category_id === id))
})

function clearCategoryFilter() {
  router.replace({ query: { ...route.query, category: undefined } })
}

const openTodos = computed(() =>
  scopedTodos.value.filter(t => t.status === 'pending' || t.status === 'in_progress')
)
const scopedInProgress = computed(() => scopedTodos.value.filter(t => t.status === 'in_progress'))
const scopedCompleted = computed(() => scopedTodos.value.filter(t => t.status === 'completed'))
const completedCount = computed(() => todosStore.completedTodos.length)

const tabs = computed(() => [
  { value: 'open' as Tab, label: 'Por hacer', count: openTodos.value.length },
  { value: 'in_progress' as Tab, label: 'En curso', count: scopedInProgress.value.length },
  { value: 'done' as Tab, label: 'Hechas', count: scopedCompleted.value.length }
])

const todoToDeleteTitle = computed(
  () => todosStore.todos.find(t => t.id === todoToDelete.value)?.title ?? ''
)

// Resumen de una línea bajo el título: lo que importa ahora
const summary = computed(() => {
  const today = new Date()
  let overdue = 0
  let dueToday = 0
  let week = 0
  for (const t of openTodos.value) {
    if (!t.due_date) continue
    const days = differenceInCalendarDays(new Date(t.due_date), today)
    if (days < 0) overdue++
    else if (days === 0) dueToday++
    else if (days <= 7) week++
  }
  const parts: string[] = []
  if (overdue) parts.push(`${overdue} ${overdue === 1 ? 'vencida' : 'vencidas'}`)
  if (dueToday) parts.push(`${dueToday} para hoy`)
  if (week) parts.push(`${week} en los próximos 7 días`)
  if (parts.length) return parts.join(' · ')
  return openTodos.value.length ? 'Nada vence esta semana' : 'Nada pendiente'
})

const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, medium: 2, low: 3 }

function byDueThenPriority(a: TodoWithRelations, b: TodoWithRelations) {
  const da = a.due_date ? new Date(a.due_date).getTime() : Infinity
  const db = b.due_date ? new Date(b.due_date).getTime() : Infinity
  if (da !== db) return da - db
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const visibleTodos = computed(() => {
  let list: TodoWithRelations[]
  if (currentTab.value === 'in_progress') list = scopedInProgress.value
  else if (currentTab.value === 'done') list = scopedCompleted.value
  else list = openTodos.value

  const query = searchQuery.value.trim().toLowerCase()
  if (query) {
    list = list.filter(todo =>
      todo.title.toLowerCase().includes(query) ||
      todo.description?.toLowerCase().includes(query) ||
      todo.category?.name.toLowerCase().includes(query) ||
      todo.tags?.some(tag => tag.name.toLowerCase().includes(query))
    )
  }
  return list
})

// Agrupa por día de entrega: vencidas, hoy, mañana, cada día de la semana, más adelante y sin fecha
const groups = computed<Group[]>(() => {
  if (currentTab.value === 'done') {
    const items = [...visibleTodos.value].sort(
      (a, b) => new Date(b.completed_at ?? b.updated_at).getTime() - new Date(a.completed_at ?? a.updated_at).getTime()
    )
    return items.length ? [{ key: 'done', label: 'Hechas', tone: 'done', order: 0, items }] : []
  }

  const today = new Date()
  const map = new Map<string, Group>()
  const put = (key: string, make: () => Omit<Group, 'items' | 'key'>, todo: TodoWithRelations) => {
    if (!map.has(key)) map.set(key, { key, items: [], ...make() })
    map.get(key)!.items.push(todo)
  }

  for (const todo of visibleTodos.value) {
    if (!todo.due_date) {
      put('none', () => ({ label: 'Sin fecha', tone: 'none', order: 100000 }), todo)
      continue
    }
    const due = new Date(todo.due_date)
    const days = differenceInCalendarDays(due, today)
    if (days < 0) {
      put('overdue', () => ({ label: 'Vencidas', tone: 'overdue', order: -1 }), todo)
    } else if (days === 0) {
      put('today', () => ({ label: 'Hoy', sublabel: format(today, "EEE d MMM", { locale: es }), tone: 'today', order: 0 }), todo)
    } else if (days === 1) {
      put('tomorrow', () => ({ label: 'Mañana', sublabel: format(due, "EEE d MMM", { locale: es }), tone: 'soon', order: 1 }), todo)
    } else if (days <= 6) {
      const key = format(due, 'yyyy-MM-dd')
      put(key, () => ({
        label: capitalize(format(due, 'EEEE', { locale: es })),
        sublabel: format(due, 'd MMM', { locale: es }),
        tone: days <= 3 ? 'soon' : 'later',
        order: days
      }), todo)
    } else {
      put('later', () => ({
        label: 'Más adelante',
        sublabel: `desde ${format(addDays(today, 7), 'd MMM', { locale: es })}`,
        tone: 'later',
        order: 1000
      }), todo)
    }
  }

  const list = [...map.values()].sort((a, b) => a.order - b.order)
  list.forEach(g => g.items.sort(byDueThenPriority))
  return list
})

const emptyState = computed(() => {
  if (searchQuery.value.trim()) {
    return {
      icon: MagnifyingGlassIcon,
      title: `Nada coincide con «${searchQuery.value.trim()}»`,
      text: 'Prueba con otra palabra, una materia o una etiqueta.',
      action: { label: 'Limpiar búsqueda', run: () => (searchQuery.value = '') }
    }
  }
  if (categoryFilter.value && scopedTodos.value.length === 0) {
    return {
      icon: TagIcon,
      title: filterCategory.value ? `No hay tareas en «${filterCategory.value.name}»` : 'Todas tus tareas tienen categoría',
      text: filterCategory.value ? 'Apunta una arriba y se guardará en esta categoría.' : 'No queda ninguna tarea sin categoría.',
      action: { label: 'Ver todas las tareas', run: clearCategoryFilter }
    }
  }
  if (todosStore.todos.length === 0) {
    return {
      icon: ClipboardDocumentListIcon,
      title: 'Aún no tienes tareas',
      text: 'Apunta la primera en la línea de arriba, o crea una con todos los detalles.',
      action: { label: 'Crear una tarea', run: openCreateForm }
    }
  }
  if (currentTab.value === 'in_progress') {
    return {
      icon: ClipboardDocumentListIcon,
      title: 'Nada en curso',
      text: 'Marca una tarea como «En curso» al editarla para seguirla aquí.',
      action: null
    }
  }
  if (currentTab.value === 'done') {
    return {
      icon: CheckBadgeIcon,
      title: 'Todavía no has completado ninguna',
      text: 'Las tareas que marques como hechas aparecerán aquí.',
      action: null
    }
  }
  return {
    icon: CheckBadgeIcon,
    title: 'Lo tienes todo al día',
    text: 'No te queda nada pendiente. Apunta lo siguiente cuando llegue.',
    action: null
  }
})

onMounted(async () => {
  // Si ya hay tareas se muestran al instante y se actualizan en segundo plano
  await todosStore.fetchTodos()
})

async function quickAdd() {
  const title = quickTitle.value.trim()
  if (!title || quickSaving.value) return

  let dueDate: string | null = null
  if (quickWhen.value === 'today') dueDate = endOfDay(new Date()).toISOString()
  if (quickWhen.value === 'tomorrow') dueDate = endOfDay(addDays(new Date(), 1)).toISOString()

  quickSaving.value = true
  const result = await todosStore.createTodo({
    title,
    due_date: dueDate,
    priority: 'medium',
    status: 'pending',
    // Con el filtro de una categoría puesto, lo apuntado va a esa categoría
    category_id: filterCategory.value?.id ?? null
  } as TodoInsert)
  quickSaving.value = false

  if (result.success) {
    quickTitle.value = ''
    success('Tarea apuntada')
  } else {
    error(result.error || 'No se pudo guardar la tarea')
  }
}

function openCreateForm() {
  selectedTodo.value = null
  showForm.value = true
}

function editTodo(todo: TodoWithRelations) {
  selectedTodo.value = todo
  showForm.value = true
}

async function toggleTodo(id: string) {
  const wasDone = todosStore.todos.find(t => t.id === id)?.status === 'completed'
  const result = await todosStore.toggleTodoStatus(id)
  if (result?.success) {
    success(wasDone ? 'Tarea pendiente de nuevo' : 'Tarea completada')
  } else {
    error('No se pudo actualizar la tarea')
  }
}

function deleteTodo(id: string) {
  todoToDelete.value = id
  showDeleteModal.value = true
}

function closeDeleteModal() {
  showDeleteModal.value = false
  todoToDelete.value = null
}

async function confirmDelete() {
  if (!todoToDelete.value) return
  const result = await todosStore.deleteTodo(todoToDelete.value)
  if (result?.success) success('Tarea eliminada')
  else error('No se pudo eliminar la tarea')
  closeDeleteModal()
}

async function deleteCompletedTodos() {
  let deletedCount = 0
  let errorCount = 0
  for (const todo of [...todosStore.completedTodos]) {
    const result = await todosStore.deleteTodo(todo.id)
    if (result?.success) deletedCount++
    else errorCount++
  }
  showDeleteCompletedModal.value = false
  if (deletedCount > 0) success(`${deletedCount} ${deletedCount === 1 ? 'tarea eliminada' : 'tareas eliminadas'}`)
  if (errorCount > 0) error(`No se pudieron eliminar ${errorCount}`)
}

async function handleSubmit(data: TodoInsert | TodoUpdate) {
  try {
    const editing = !!selectedTodo.value
    const result = editing
      ? await todosStore.updateTodo(selectedTodo.value!.id, data as TodoUpdate)
      : await todosStore.createTodo(data as TodoInsert)

    if (result.success) {
      success(editing ? 'Tarea actualizada' : 'Tarea creada')
      closeForm()
    } else {
      error(result.error || 'No se pudo guardar la tarea')
    }
  } catch (err) {
    console.error('Error en handleSubmit:', err)
    error('Algo salió mal al guardar')
  }
}

function closeForm() {
  showForm.value = false
  selectedTodo.value = null
}
</script>

<style scoped>
.todos-view {
  min-height: 100vh;
  background: var(--color-gray-50);
}

.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: 2rem;
  max-width: 1200px;
  margin: 0 auto;
  padding: 2rem;
}

.side {
  position: sticky;
  top: 5.5rem;
  align-self: start;
}

/* Cabecera */
.page-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.5rem;
}

.page-heading h1 {
  margin: 0;
  font-size: 2rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--color-gray-900);
}

.page-summary {
  margin: 0.25rem 0 0;
  font-size: 0.875rem;
  color: var(--color-gray-500);
}

.page-actions {
  display: flex;
  gap: 0.5rem;
}

.page-actions .ai-trigger {
  display: none;
}

.btn-icon {
  width: 1.125rem;
  height: 1.125rem;
}

.btn-primary,
.btn-secondary,
.btn-ghost,
.btn-danger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  min-height: 2.5rem;
  padding: 0 1rem;
  border-radius: 8px;
  font-size: 0.875rem;
  font-weight: 600;
  white-space: nowrap;
  transition: background-color var(--transition-fast), border-color var(--transition-fast), color var(--transition-fast);
}

.btn-primary {
  border: 1px solid var(--color-primary-strong);
  background: var(--color-primary-strong);
  color: #ffffff;
}

.btn-primary:hover {
  border-color: var(--color-primary-ink);
  background: var(--color-primary-ink);
}

.btn-secondary {
  border: 1px solid var(--color-gray-300);
  background: #ffffff;
  color: var(--color-gray-900);
}

.btn-secondary:hover:not(:disabled) {
  border-color: var(--color-gray-500);
}

.btn-ghost {
  border: 1px solid transparent;
  background: transparent;
  color: var(--color-gray-700);
}

.btn-ghost:hover {
  background: var(--color-surface-muted);
  color: var(--color-gray-900);
}

.btn-danger {
  border: 1px solid var(--color-error-deep);
  background: var(--color-error-deep);
  color: #ffffff;
}

.btn-danger:hover {
  background: var(--color-error-ink);
}

/* Apuntar rápido */
.quick-add {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 0.5rem;
  margin-bottom: 1rem;
  padding: 0.375rem;
  background: #ffffff;
  border: 1px solid var(--color-line);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(26, 28, 29, 0.06);
  transition: border-color var(--transition-fast), box-shadow var(--transition-fast);
}

.quick-add:focus-within {
  border-color: var(--color-primary-tint);
  box-shadow: 0 0 0 3px var(--color-primary-wash);
}

.quick-input,
.quick-when {
  min-height: 2.5rem;
  border: none;
  background: transparent;
  font-size: 1rem;
  color: var(--color-gray-900);
}

.quick-input {
  padding: 0 0.75rem;
}

.quick-input::placeholder {
  color: var(--color-gray-500);
}

.quick-input:focus,
.quick-when:focus {
  outline: none;
}

.quick-when {
  padding: 0 0.5rem;
  border-left: 1px solid var(--color-line);
  font-size: 0.875rem;
  color: var(--color-gray-700);
}

.quick-when:focus-visible,
.quick-input:focus-visible {
  outline: none;
}

.quick-submit:disabled {
  opacity: 0.5;
}

/* Pestañas y búsqueda */
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
}

.tabs {
  display: inline-flex;
  gap: 0.25rem;
  padding: 0.25rem;
  background: var(--color-surface-muted);
  border-radius: 8px;
}

.tab {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: 2rem;
  padding: 0 0.75rem;
  border: none;
  border-radius: 6px;
  background: transparent;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--color-gray-700);
  white-space: nowrap;
}

.tab:hover {
  color: var(--color-gray-900);
}

.tab.active {
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(26, 28, 29, 0.1);
  font-weight: 600;
  color: var(--color-primary-ink);
}

.tab-count {
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  color: var(--color-gray-500);
}

.tab.active .tab-count {
  color: var(--color-primary-ink);
}

.search {
  position: relative;
  flex: 0 1 240px;
}

.search-icon {
  position: absolute;
  top: 50%;
  left: 0.75rem;
  width: 1rem;
  height: 1rem;
  color: var(--color-gray-500);
  transform: translateY(-50%);
  pointer-events: none;
}

.search input {
  width: 100%;
  min-height: 2.5rem;
  padding: 0 0.75rem 0 2.25rem;
  border: 1px solid var(--color-gray-300);
  border-radius: 8px;
  background: #ffffff;
  font-size: 0.875rem;
  color: var(--color-gray-900);
}

.search input:focus {
  border-color: var(--color-primary-tint);
  outline: none;
  box-shadow: 0 0 0 3px var(--color-primary-wash);
}

/* Filtro de categoría activo */
.filter-bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: -0.25rem 0 1rem;
  font-size: 0.875rem;
}

.filter-label {
  color: var(--color-gray-500);
}

.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: 2rem;
  padding: 0 0.25rem 0 0.75rem;
  border: 1px solid var(--color-line);
  border-radius: 9999px;
  background: #ffffff;
  font-weight: 600;
  color: var(--color-gray-900);
}

.filter-dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 9999px;
}

.filter-clear {
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border: none;
  border-radius: 9999px;
  background: transparent;
  color: var(--color-gray-500);
}

.filter-clear:hover {
  background: var(--color-surface-muted);
  color: var(--color-gray-900);
}

.filter-clear svg {
  width: 1rem;
  height: 1rem;
}

/* La hoja con el riel */
.sheet {
  overflow: clip;
  background: #ffffff;
  border: 1px solid var(--color-line);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(26, 28, 29, 0.08);
}

.day {
  --node: var(--color-gray-400);
  --label: var(--color-gray-900);

  display: grid;
  grid-template-columns: 9.5rem minmax(0, 1fr);
  border-top: 1px solid var(--color-line);
}

.day:first-of-type {
  border-top: none;
}

.day--overdue { --node: var(--color-error-deep); --label: var(--color-error-ink); }
.day--today { --node: var(--color-primary); --label: var(--color-primary-strong); }
.day--soon { --node: var(--color-gray-700); }
.day--later { --node: var(--color-gray-400); }
.day--done { --node: var(--color-success-strong); --label: var(--color-success-ink); }

.rail {
  position: relative;
  padding: 0.625rem 0.75rem 0.625rem 2.25rem;
  background: var(--color-gray-50);
  border-right: 1px solid var(--color-line);
}

/* La línea del riel atraviesa todos los grupos */
.rail::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 1.0625rem;
  width: 2px;
  background: var(--color-line);
}

.day:first-of-type .rail::before {
  top: 1.25rem;
}

.day:last-of-type .rail::before {
  bottom: auto;
  height: 1.25rem;
}

.rail-node {
  position: absolute;
  top: 1.0625rem;
  left: 0.75rem;
  width: 0.75rem;
  height: 0.75rem;
  border: 2px solid #ffffff;
  border-radius: 9999px;
  background: var(--node);
  box-shadow: 0 0 0 1px var(--node);
}

/* Hoy: el nodo más grande del riel, relleno de tomate */
.day--today .rail-node {
  top: 0.875rem;
  left: 0.625rem;
  width: 1rem;
  height: 1rem;
}

.day--none .rail-node {
  background: #ffffff;
  box-shadow: 0 0 0 1.5px var(--color-gray-400);
}

.rail-label {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 700;
  line-height: 1.3;
  color: var(--label);
}

.rail-label {
  white-space: nowrap;
}

.rail-sub {
  margin: 0;
  font-size: 0.75rem;
  line-height: 1.4;
  color: var(--color-gray-500);
}

.rows {
  position: relative;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Al completar, la fila se aparta y las demás suben a ocupar su sitio */
.row-leave-active {
  position: absolute;
  width: 100%;
  transition: opacity 200ms ease-in, transform 200ms ease-in;
}

.row-leave-to {
  opacity: 0;
  transform: translateX(12px);
}

.row-enter-active {
  transition: opacity 220ms ease-out, transform 220ms cubic-bezier(0.16, 1, 0.3, 1);
}

.row-enter-from {
  opacity: 0;
  transform: translateY(-6px);
}

.row-move {
  transition: transform 240ms cubic-bezier(0.16, 1, 0.3, 1);
}

.done-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.625rem 0.75rem 0.625rem 1rem;
  border-bottom: 1px solid var(--color-line);
  font-size: 0.875rem;
  color: var(--color-gray-700);
}

.btn-text-danger {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: 2.25rem;
  padding: 0 0.625rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-error-ink);
}

.btn-text-danger:hover {
  background: var(--color-error-wash);
}

/* Vacío y carga */
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 3.5rem 1.5rem;
  text-align: center;
}

.empty-icon {
  width: 2.5rem;
  height: 2.5rem;
  margin-bottom: 0.75rem;
  color: var(--color-gray-400);
}

.empty-title {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 600;
  color: var(--color-gray-900);
}

.empty-text {
  max-width: 36ch;
  margin: 0.25rem 0 1.25rem;
  font-size: 0.875rem;
  color: var(--color-gray-500);
}

.skeleton {
  margin: 0;
  padding: 0.5rem 0;
  list-style: none;
}

.skeleton-row {
  display: grid;
  grid-template-columns: 1.375rem 1fr 3rem;
  align-items: center;
  gap: 0.75rem;
  height: 3.25rem;
  padding: 0 1rem;
}

.sk-dot,
.sk-line,
.sk-num {
  height: 0.75rem;
  border-radius: 6px;
  background: linear-gradient(90deg, var(--color-surface-muted) 0%, var(--color-gray-50) 50%, var(--color-surface-muted) 100%);
  background-size: 200% 100%;
  animation: shimmer 1.4s ease-in-out infinite;
}

.sk-dot {
  height: 1.375rem;
  border-radius: 9999px;
}

.sk-num {
  justify-self: end;
  width: 2rem;
}

@keyframes shimmer {
  from { background-position: 100% 0; }
  to { background-position: -100% 0; }
}

/* Modales de confirmación */
.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(26, 28, 29, 0.5);
}

.modal {
  width: min(420px, 100%);
  padding: 1.5rem;
  background: #ffffff;
  border-radius: 12px;
  box-shadow: 0 24px 48px -16px rgba(26, 28, 29, 0.35);
}

.modal h3 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--color-gray-900);
}

.modal-subject {
  margin: 0.5rem 0 0;
  font-weight: 600;
  color: var(--color-gray-700);
}

.modal-text {
  margin: 0.5rem 0 0;
  font-size: 0.875rem;
  color: var(--color-gray-500);
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 1.5rem;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  white-space: nowrap;
}

/* Tablet y móvil: la columna de IA pasa a un botón en la cabecera */
@media (max-width: 1024px) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
    padding: 1.5rem;
  }

  .side {
    display: none;
  }

  .page-actions .ai-trigger {
    display: inline-flex;
  }
}

@media (max-width: 640px) {
  .layout {
    padding: 1rem 0.75rem 6rem;
  }

  .page-header {
    flex-wrap: wrap;
    align-items: flex-start;
  }

  .page-actions {
    width: 100%;
  }

  .page-actions > * {
    flex: 1;
  }

  .quick-add {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .quick-submit {
    grid-column: 1 / -1;
  }

  .toolbar {
    flex-direction: column;
    align-items: stretch;
  }

  .tabs {
    display: flex;
  }

  .tab {
    flex: 1;
    justify-content: center;
    padding: 0 0.5rem;
  }

  .search {
    flex-basis: auto;
  }

  /* El riel se convierte en una banda fija arriba de cada grupo */
  .day {
    grid-template-columns: minmax(0, 1fr);
  }

  .rail {
    position: sticky;
    top: 4rem;
    z-index: 1;
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    padding: 0.5rem 0.75rem 0.5rem 2rem;
    border-right: none;
    border-bottom: 1px solid var(--color-line);
  }

  .rail::before {
    display: none;
  }

  .rail-node {
    top: 50%;
    left: 0.75rem;
    transform: translateY(-50%);
  }

  .rail-sub {
    flex: 1;
  }

}

@media (prefers-reduced-motion: reduce) {
  .row-leave-active,
  .row-enter-active,
  .row-move {
    transition: opacity 150ms linear;
  }

  .row-leave-to,
  .row-enter-from {
    transform: none;
  }

  .sk-dot,
  .sk-line,
  .sk-num {
    animation: none;
  }
}
</style>
