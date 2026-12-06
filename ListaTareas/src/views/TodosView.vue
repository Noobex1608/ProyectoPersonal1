<template>
  <div class="todos-view">
    <NavBar />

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

        <QuickAdd :category-id="filterCategory?.id ?? null" />

        <div class="toolbar">
          <div class="view-switch" role="group" aria-label="Vista">
            <button type="button" class="view-btn" :class="{ active: view === 'list' }" :aria-pressed="view === 'list'" @click="setView('list')">
              <ListBulletIcon class="view-icon" aria-hidden="true" />
              Lista
            </button>
            <button type="button" class="view-btn" :class="{ active: view === 'month' }" :aria-pressed="view === 'month'" @click="setView('month')">
              <CalendarDaysIcon class="view-icon" aria-hidden="true" />
              Mes
            </button>
          </div>

          <div v-if="view === 'list'" class="tabs" role="tablist" aria-label="Filtrar tareas">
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

          <div v-if="view === 'list'" class="search">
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

        <TaskCalendar
          v-if="view === 'month'"
          :todos="scopedTodos"
          @toggle="toggleTodo"
          @edit="editTodo"
          @delete="deleteTodo"
          @create="createOnDay"
        />

        <TaskTimeline
          v-else
          :loading="showSkeleton"
          :groups="groups"
          :empty="emptyState"
          :completed-count="currentTab === 'done' && !categoryFilter ? completedCount : 0"
          @toggle="toggleTodo"
          @edit="editTodo"
          @delete="deleteTodo"
          @delete-completed="showDeleteCompletedModal = true"
        />
      </main>

      <div class="side">
        <AIAssistantPanel ref="aiPanel" />
      </div>
    </div>

    <TodoForm
      v-if="showForm"
      :todo="selectedTodo"
      :initial="sharedTodo"
      @close="closeForm"
      @submit="handleSubmit"
    />

    <ConfirmDialog
      :open="showDeleteModal"
      title="¿Eliminar esta tarea?"
      :subject="todoToDeleteTitle"
      text="Se borrará con sus subtareas. No se puede deshacer."
      confirm-label="Eliminar"
      @cancel="closeDeleteModal"
      @confirm="confirmDelete"
    />

    <ConfirmDialog
      :open="showDeleteCompletedModal"
      :title="`¿Eliminar ${completedCount} ${completedCount === 1 ? 'tarea completada' : 'tareas completadas'}?`"
      text="Se borrarán con sus subtareas. No se puede deshacer."
      confirm-label="Eliminar todas"
      @cancel="showDeleteCompletedModal = false"
      @confirm="deleteCompletedTodos"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { OFFLINE_QUEUED_MESSAGE } from '@/utils/networkError'
import {
  PlusIcon,
  MagnifyingGlassIcon,
  ClipboardDocumentListIcon,
  CheckBadgeIcon,
  SparklesIcon,
  XMarkIcon,
  TagIcon,
  ListBulletIcon,
  CalendarDaysIcon
} from '@heroicons/vue/24/outline'
import { useRoute, useRouter } from 'vue-router'
import { useTodosStore } from '../stores/todos'
import { useCategoriesStore } from '../stores/categories'
import { useToast } from '../composables/useToast'
import NavBar from '../components/NavBar.vue'
import QuickAdd from '../components/todos/QuickAdd.vue'
import TaskTimeline, { type EmptyState } from '../components/todos/TaskTimeline.vue'
import ConfirmDialog from '../components/todos/ConfirmDialog.vue'
import TodoForm from '../components/TodoForm.vue'
import TaskCalendar from '../components/todos/TaskCalendar.vue'
import AIAssistantPanel from '../components/AIAssistantPanel.vue'
import { groupByDue, groupCompleted, openTodosSummary, searchTodos, type TodoGroup } from '../utils/todoGroups'
import type { TodoWithRelations, TodoInsert, TodoUpdate } from '../interfaces'
import { sharedToTodo } from '../utils/pwa'

type Tab = 'open' | 'in_progress' | 'done'
type Group = TodoGroup<TodoWithRelations>

const todosStore = useTodosStore()
const categoriesStore = useCategoriesStore()
const route = useRoute()
const router = useRouter()
const { success, error, info } = useToast()

const aiPanel = ref<InstanceType<typeof AIAssistantPanel> | null>(null)
const showForm = ref(false)
const selectedTodo = ref<TodoWithRelations | null>(null)
const currentTab = ref<Tab>('open')
const searchQuery = ref('')

const showDeleteModal = ref(false)
const todoToDelete = ref<string | null>(null)
const showDeleteCompletedModal = ref(false)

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
const summary = computed(() => openTodosSummary(openTodos.value, new Date()))

const visibleTodos = computed(() => {
  let list: TodoWithRelations[]
  if (currentTab.value === 'in_progress') list = scopedInProgress.value
  else if (currentTab.value === 'done') list = scopedCompleted.value
  else list = openTodos.value

  return searchTodos(list, searchQuery.value)
})

// Agrupa por día de entrega: vencidas, hoy, mañana, cada día de la semana, más adelante y sin fecha
const groups = computed<Group[]>(() =>
  currentTab.value === 'done' ? groupCompleted(visibleTodos.value) : groupByDue(visibleTodos.value, new Date())
)

const emptyState = computed<EmptyState>(() => {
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
  openFromLaunch()
  // Si ya hay tareas se muestran al instante y se actualizan en segundo plano
  await todosStore.fetchTodos()
})

// Lo que llega de fuera de la app: el acceso directo «Nueva tarea» (?new=1) y
// «Compartir → Apunta» desde otra app (?title=&text=&url=). Se abre el formulario
// y se limpia la URL para que no vuelva a abrirse al recargar
const sharedTodo = ref<{ title: string; description: string | null; due_date?: string | null } | null>(null)

// Lista o calendario del mes; se recuerda entre visitas
type View = 'list' | 'month'
const VIEW_KEY = 'apunta:todos-view'
const view = ref<View>(localStorage.getItem(VIEW_KEY) === 'month' ? 'month' : 'list')

function setView(next: View) {
  view.value = next
  try {
    localStorage.setItem(VIEW_KEY, next)
  } catch {
    // Sin almacenamiento: vale solo para esta visita
  }
}

// «Añadir» en un día del calendario: tarea nueva con esa fecha (al final del día)
function createOnDay(day: string) {
  selectedTodo.value = null
  sharedTodo.value = { title: '', description: null, due_date: `${day}T23:59` }
  showForm.value = true
}
const LAUNCH_PARAMS = ['new', 'title', 'text', 'url'] as const

function queryText(value: unknown) {
  return typeof value === 'string' ? value : null
}

function openFromLaunch() {
  const query = route.query
  if (!LAUNCH_PARAMS.some(key => key in query)) return
  const shared = sharedToTodo({ title: queryText(query.title), text: queryText(query.text), url: queryText(query.url) })
  if (shared || 'new' in query) {
    selectedTodo.value = null
    sharedTodo.value = shared
    showForm.value = true
  }
  const rest = { ...query }
  for (const key of LAUNCH_PARAMS) delete rest[key]
  router.replace({ query: rest })
}

// Por si ya estaba en esta página cuando llega el acceso directo o lo compartido
watch(() => route.query, openFromLaunch)

function openCreateForm() {
  selectedTodo.value = null
  sharedTodo.value = null
  showForm.value = true
}

function editTodo(todo: TodoWithRelations) {
  selectedTodo.value = todo
  sharedTodo.value = null
  showForm.value = true
}

async function toggleTodo(id: string) {
  const wasDone = todosStore.todos.find(t => t.id === id)?.status === 'completed'
  const result = await todosStore.toggleTodoStatus(id)
  if (result?.queued) info(OFFLINE_QUEUED_MESSAGE)
  else if (result?.success) {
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
  if (result?.queued) info(OFFLINE_QUEUED_MESSAGE)
  else if (result?.success) success('Tarea eliminada')
  else error('No se pudo eliminar la tarea')
  closeDeleteModal()
}

async function deleteCompletedTodos() {
  let deletedCount = 0
  let errorCount = 0
  let queuedCount = 0
  for (const todo of [...todosStore.completedTodos]) {
    const result = await todosStore.deleteTodo(todo.id)
    if (result?.queued) queuedCount++
    if (result?.success) deletedCount++
    else errorCount++
  }
  showDeleteCompletedModal.value = false
  if (queuedCount > 0) info(OFFLINE_QUEUED_MESSAGE)
  else if (deletedCount > 0) success(`${deletedCount} ${deletedCount === 1 ? 'tarea eliminada' : 'tareas eliminadas'}`)
  if (errorCount > 0) error(`No se pudieron eliminar ${errorCount}`)
}

async function handleSubmit(data: TodoInsert | TodoUpdate) {
  try {
    const editing = !!selectedTodo.value
    const result = editing
      ? await todosStore.updateTodo(selectedTodo.value!.id, data as TodoUpdate)
      : await todosStore.createTodo(data as TodoInsert)

    if (result.success) {
      if (result.queued) info(editing ? OFFLINE_QUEUED_MESSAGE : 'Sin conexión: la tarea queda en el teléfono y se subirá al volver la red')
      else success(editing ? 'Tarea actualizada' : 'Tarea creada')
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
  sharedTodo.value = null
}
</script>

<style scoped src="../components/todos/todos-ui.css"></style>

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

/* Lista o calendario */
.view-switch {
  display: inline-flex;
  gap: 0.25rem;
  padding: 0.25rem;
  background: var(--color-surface-muted);
  border-radius: 8px;
}

.view-btn {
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
  cursor: pointer;
}

.view-btn.active {
  background: var(--color-surface);
  box-shadow: 0 1px 3px rgba(26, 28, 29, 0.1);
  font-weight: 600;
  color: var(--color-primary-ink);
}

.view-icon {
  width: 1rem;
  height: 1rem;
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
  background: var(--color-surface);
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
  background: var(--color-surface);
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
  background: var(--color-surface);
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

  .toolbar {
    flex-direction: column;
    align-items: stretch;
  }

  .tabs,
  .view-switch {
    display: flex;
  }

  .view-btn {
    flex: 1;
    justify-content: center;
  }

  .tab {
    flex: 1;
    justify-content: center;
    padding: 0 0.5rem;
  }

  .search {
    flex-basis: auto;
  }
}
</style>
