<template>
  <div class="categories-view">
    <NavBar />

    <div class="layout">
      <main class="main">
        <header class="page-header">
          <div class="page-heading">
            <h1>Categorías</h1>
            <p class="page-summary">{{ summary }}</p>
          </div>
          <button v-if="!(isNarrow && composerOpen)" type="button" class="btn-primary new-trigger" @click="startCreate">
            <PlusIcon class="btn-icon" aria-hidden="true" />
            Nueva categoría
          </button>
        </header>

        <!-- En tablet y móvil el editor aparece aquí, encima de la lista -->
        <div v-if="isNarrow && composerOpen" ref="inlineSlot" class="inline-composer">
          <CategoryComposer
            :mode="editing ? 'edit' : 'create'"
            :form="form"
            :saving="saving"
            :name-error="nameError"
            closable
            @submit="handleSubmit"
            @cancel="cancelEdit"
          />
        </div>

        <section class="sheet" aria-live="polite" :aria-busy="showSkeleton">
          <ul v-if="showSkeleton" class="skeleton" aria-label="Cargando categorías">
            <li v-for="n in 4" :key="n" class="skeleton-row">
              <span class="sk-tile"></span>
              <span class="sk-lines">
                <span class="sk-line" :style="{ width: `${30 + ((n * 13) % 30)}%` }"></span>
                <span class="sk-line sk-line--short"></span>
              </span>
            </li>
          </ul>

          <div v-else-if="categories.length === 0" class="empty">
            <TagIcon class="empty-icon" aria-hidden="true" />
            <p class="empty-title">Agrupa tus tareas por asignatura o tema</p>
            <p class="empty-text">
              Con categorías ves de un vistazo cuánto te queda en cada materia. Empieza con una de estas o crea la tuya.
            </p>
            <div class="presets">
              <button
                v-for="preset in PRESETS"
                :key="preset.name"
                type="button"
                class="preset"
                :disabled="saving"
                @click="createPreset(preset)"
              >
                <span class="preset-tile" :style="tileStyle(preset.color)" aria-hidden="true"><CategoryIcon :icon="preset.icon" /></span>
                {{ preset.name }}
              </button>
            </div>
          </div>

          <template v-else>
            <TransitionGroup tag="ul" name="row" class="rows">
              <li
                v-for="item in rows"
                :key="item.category.id"
                class="cat-row"
                :class="{ 'is-editing': editing?.id === item.category.id }"
              >
                <button
                  type="button"
                  class="cat-main"
                  :aria-label="`Ver las tareas de ${item.category.name}`"
                  @click="openInTasks(item.category.id)"
                >
                  <span class="cat-tile" :style="tileStyle(item.category.color)" aria-hidden="true">
                    <CategoryIcon :icon="item.category.icon" :name="item.category.name" />
                  </span>

                  <span class="cat-body">
                    <span class="cat-name">{{ item.category.name }}</span>
                    <span class="cat-meta">
                      <span v-if="item.overdue" class="chip chip--overdue">
                        {{ item.overdue }} {{ item.overdue === 1 ? 'vencida' : 'vencidas' }}
                      </span>
                      <span>{{ countLabel(item) }}</span>
                      <span v-if="categoriesStore.unsyncedIds.has(item.category.id)" class="pending" title="Se subirá cuando vuelva la conexión">
                        <CloudArrowUpIcon class="pending-icon" aria-hidden="true" />
                        Sin subir
                      </span>
                    </span>
                    <span v-if="item.total" class="progress" aria-hidden="true">
                      <span
                        class="progress-fill"
                        :style="{ width: `${(item.done / item.total) * 100}%`, backgroundColor: item.category.color }"
                      ></span>
                    </span>
                  </span>

                  <span class="cat-next" :class="`tone-${item.next.tone}`" :title="item.next.title">
                    <span v-if="item.next.value" class="next-value">{{ item.next.value }}</span>
                    <span v-if="item.next.unit" class="next-unit">{{ item.next.unit }}</span>
                    <span v-if="!item.next.value" class="next-none">{{ item.next.title }}</span>
                  </span>
                </button>

                <span class="cat-actions">
                  <button
                    type="button"
                    class="cat-action"
                    :aria-label="`Editar ${item.category.name}`"
                    @click="startEdit(item.category)"
                  >
                    <PencilSquareIcon aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    class="cat-action cat-action--danger"
                    :aria-label="`Eliminar ${item.category.name}`"
                    @click="askDelete(item.category)"
                  >
                    <TrashIcon aria-hidden="true" />
                  </button>
                </span>
              </li>
            </TransitionGroup>

            <button
              v-if="uncategorizedOpen > 0"
              type="button"
              class="uncategorized"
              @click="openInTasks('none')"
            >
              <span>
                {{ uncategorizedOpen }} {{ uncategorizedOpen === 1 ? 'tarea pendiente' : 'tareas pendientes' }} sin categoría
              </span>
              <ChevronRightIcon class="btn-icon" aria-hidden="true" />
            </button>
          </template>
        </section>
      </main>

      <!-- Escritorio: el editor vive en la columna lateral -->
      <div v-if="!isNarrow" class="side">
        <CategoryComposer
          ref="sideComposer"
          :mode="editing ? 'edit' : 'create'"
          :form="form"
          :saving="saving"
          :name-error="nameError"
          @submit="handleSubmit"
          @cancel="cancelEdit"
        />
      </div>
    </div>

    <!-- Confirmar eliminación -->
    <Teleport to="body">
      <div v-if="toDelete" class="modal-overlay" @click.self="toDelete = null">
        <div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-cat-title">
          <h3 id="delete-cat-title">¿Eliminar «{{ toDelete.name }}»?</h3>
          <p class="modal-text">
            <template v-if="deleteCount > 0">
              Sus {{ deleteCount }} {{ deleteCount === 1 ? 'tarea no se borra' : 'tareas no se borran' }}:
              {{ deleteCount === 1 ? 'se quedará' : 'se quedarán' }} sin categoría.
            </template>
            <template v-else>No tiene tareas. No se puede deshacer.</template>
          </p>
          <div class="modal-actions">
            <button ref="cancelDeleteBtn" type="button" class="btn-ghost" @click="toDelete = null">Cancelar</button>
            <button type="button" class="btn-danger" :disabled="deleting" @click="confirmDelete">
              {{ deleting ? 'Eliminando…' : 'Eliminar' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { useRouter } from 'vue-router'
import { differenceInCalendarDays, format } from 'date-fns'
import { es } from 'date-fns/locale'
import { PlusIcon, PencilSquareIcon, TrashIcon, TagIcon, ChevronRightIcon, CloudArrowUpIcon } from '@heroicons/vue/24/outline'
import { OFFLINE_QUEUED_MESSAGE } from '@/utils/networkError'
import NavBar from '../components/NavBar.vue'
import CategoryIcon from '../components/CategoryIcon.vue'
import CategoryComposer, { type CategoryForm, DEFAULT_COLOR } from '../components/CategoryComposer.vue'
import { useCategoriesStore } from '../stores/categories'
import { useTodosStore } from '../stores/todos'
import { useToast } from '../composables/useToast'
import { tileStyle } from '../utils/categoryColor'
import type { Category, CategoryInsert, TodoWithRelations } from '../interfaces'

interface Row {
  category: Category
  open: number
  done: number
  total: number
  overdue: number
  next: { value: string; unit: string; tone: string; title: string }
}

const PRESETS = [
  { name: 'Universidad', icon: 'academic-cap', color: '#3D7EA6' },
  { name: 'Trabajo', icon: 'briefcase', color: '#F09D51' },
  { name: 'Personal', icon: 'home', color: '#6BA368' }
]

const router = useRouter()
const categoriesStore = useCategoriesStore()
const todosStore = useTodosStore()
const { success, info, error } = useToast()

const loaded = ref(categoriesStore.categories.length > 0)
const saving = ref(false)
const deleting = ref(false)
const editing = ref<Category | null>(null)
const composerOpen = ref(false)
const toDelete = ref<Category | null>(null)
const nameTouched = ref(false)
const form = ref<CategoryForm>(blankForm())
const sideComposer = ref<InstanceType<typeof CategoryComposer> | null>(null)
const inlineSlot = ref<HTMLElement | null>(null)
const cancelDeleteBtn = ref<HTMLButtonElement | null>(null)

// Por debajo de 1024px no hay columna lateral: el editor se abre encima de la lista
const narrowQuery = window.matchMedia('(max-width: 1024px)')
const isNarrow = ref(narrowQuery.matches)
const onNarrowChange = (e: MediaQueryListEvent) => (isNarrow.value = e.matches)

const categories = computed(() => categoriesStore.categories)
const showSkeleton = computed(() => !loaded.value && categories.value.length === 0)

function blankForm(): CategoryForm {
  return { name: '', icon: '', color: DEFAULT_COLOR }
}

// Tareas agrupadas por categoría, para contar y buscar la próxima entrega
const todosByCategory = computed(() => {
  const map = new Map<string, TodoWithRelations[]>()
  for (const todo of todosStore.todos) {
    if (!todo.category_id) continue
    if (!map.has(todo.category_id)) map.set(todo.category_id, [])
    map.get(todo.category_id)!.push(todo)
  }
  return map
})

const uncategorizedOpen = computed(
  () => todosStore.todos.filter(t => !t.category_id && t.status !== 'completed' && t.status !== 'cancelled').length
)

const rows = computed<Row[]>(() => {
  const today = new Date()
  return categories.value.map(category => {
    const list = todosByCategory.value.get(category.id) ?? []
    const openList = list.filter(t => t.status === 'pending' || t.status === 'in_progress')
    const done = list.filter(t => t.status === 'completed').length
    let overdue = 0
    let nextTodo: TodoWithRelations | null = null
    for (const t of openList) {
      if (!t.due_date) continue
      if (differenceInCalendarDays(new Date(t.due_date), today) < 0) overdue++
      if (!nextTodo || new Date(t.due_date) < new Date(nextTodo.due_date!)) nextTodo = t
    }
    return {
      category,
      open: openList.length,
      done,
      total: openList.length + done,
      overdue,
      next: describeNext(nextTodo, openList.length, today)
    }
  })
})

function describeNext(todo: TodoWithRelations | null, open: number, today: Date): Row['next'] {
  if (!todo) {
    return { value: '', unit: '', tone: 'none', title: open ? 'Sin fecha' : '' }
  }
  const due = new Date(todo.due_date!)
  const days = differenceInCalendarDays(due, today)
  const title = `Próxima: ${todo.title} · ${format(due, "EEEE d 'de' MMMM", { locale: es })}`
  if (days < 0) return { value: String(-days), unit: -days === 1 ? 'día tarde' : 'días tarde', tone: 'overdue', title }
  if (days === 0) return { value: 'Hoy', unit: '', tone: 'today', title }
  return { value: String(days), unit: days === 1 ? 'día' : 'días', tone: days <= 3 ? 'soon' : 'later', title }
}

function countLabel(row: Row) {
  if (!row.total) return 'Sin tareas'
  const parts = []
  if (row.open) parts.push(`${row.open} ${row.open === 1 ? 'pendiente' : 'pendientes'}`)
  if (row.done) parts.push(`${row.done} ${row.done === 1 ? 'hecha' : 'hechas'}`)
  return parts.join(' · ')
}

const summary = computed(() => {
  const n = categories.value.length
  if (!n) return 'Todavía no tienes categorías'
  const parts = [`${n} ${n === 1 ? 'categoría' : 'categorías'}`]
  if (uncategorizedOpen.value) {
    parts.push(`${uncategorizedOpen.value} ${uncategorizedOpen.value === 1 ? 'tarea' : 'tareas'} sin categoría`)
  }
  return parts.join(' · ')
})

const deleteCount = computed(() =>
  toDelete.value ? (todosByCategory.value.get(toDelete.value.id)?.length ?? 0) : 0
)

const nameError = computed(() => {
  if (!nameTouched.value) return ''
  const name = form.value.name.trim()
  if (!name) return 'Ponle un nombre a la categoría'
  const clash = categories.value.some(
    c => c.id !== editing.value?.id && c.name.trim().toLowerCase() === name.toLowerCase()
  )
  return clash ? 'Ya tienes una categoría con ese nombre' : ''
})

onMounted(async () => {
  narrowQuery.addEventListener('change', onNarrowChange)
  if (!todosStore.todos.length) todosStore.fetchTodos({ silent: true })
  try {
    await categoriesStore.fetchCategories()
  } finally {
    loaded.value = true
  }
})

onBeforeUnmount(() => narrowQuery.removeEventListener('change', onNarrowChange))

// El usuario solo ve el error de nombre después de intentarlo o de escribir algo
watch(() => form.value.name, name => {
  if (name.trim()) nameTouched.value = true
})

async function focusComposer() {
  await nextTick()
  if (isNarrow.value) {
    inlineSlot.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    inlineSlot.value?.querySelector<HTMLInputElement>('input[type="text"]')?.focus({ preventScroll: true })
  } else {
    sideComposer.value?.focusName()
  }
}

function startCreate() {
  editing.value = null
  form.value = blankForm()
  nameTouched.value = false
  composerOpen.value = true
  focusComposer()
}

function startEdit(category: Category) {
  editing.value = category
  form.value = { name: category.name, icon: category.icon || '', color: category.color }
  nameTouched.value = false
  composerOpen.value = true
  focusComposer()
}

function cancelEdit() {
  editing.value = null
  form.value = blankForm()
  nameTouched.value = false
  composerOpen.value = false
}

// Las tareas traen su categoría incrustada: se actualiza en local para no recargar
function syncTodos(id: string, category: Category | null) {
  for (const todo of todosStore.todos) {
    if (todo.category_id !== id) continue
    if (category) todo.category = category
    else {
      todo.category_id = null
      todo.category = undefined
    }
  }
}

async function handleSubmit() {
  nameTouched.value = true
  if (nameError.value) return
  const payload = { name: form.value.name.trim(), icon: form.value.icon || null, color: form.value.color }

  saving.value = true
  try {
    if (editing.value) {
      const result = await categoriesStore.updateCategory(editing.value.id, payload)
      if (result.error || !result.data) return error('No se pudo guardar la categoría. Inténtalo de nuevo.')
      syncTodos(result.data.id, result.data)
      if (result.queued) info(OFFLINE_QUEUED_MESSAGE)
      else success(`«${payload.name}» actualizada`)
    } else {
      const result = await categoriesStore.createCategory(payload as CategoryInsert)
      if (result.error) return error('No se pudo crear la categoría. Inténtalo de nuevo.')
      if (result.queued) info(OFFLINE_QUEUED_MESSAGE)
      else success(`«${payload.name}» creada`)
    }
    cancelEdit()
  } finally {
    saving.value = false
  }
}

async function createPreset(preset: (typeof PRESETS)[number]) {
  saving.value = true
  try {
    const result = await categoriesStore.createCategory(preset as CategoryInsert)
    if (result.error) error('No se pudo crear la categoría. Inténtalo de nuevo.')
    else if (result.queued) info(OFFLINE_QUEUED_MESSAGE)
    else success(`«${preset.name}» creada`)
  } finally {
    saving.value = false
  }
}

async function askDelete(category: Category) {
  toDelete.value = category
  await nextTick()
  cancelDeleteBtn.value?.focus()
}

async function confirmDelete() {
  const category = toDelete.value
  if (!category) return
  deleting.value = true
  try {
    const result = await categoriesStore.deleteCategory(category.id)
    if (result.error) return error('No se pudo eliminar la categoría. Inténtalo de nuevo.')
    syncTodos(category.id, null)
    if (editing.value?.id === category.id) cancelEdit()
    if (result.queued) info(OFFLINE_QUEUED_MESSAGE)
    else success(`«${category.name}» eliminada`)
  } finally {
    deleting.value = false
    toDelete.value = null
  }
}

function openInTasks(id: string) {
  router.push({ path: '/todos', query: { category: id } })
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && toDelete.value) toDelete.value = null
}
onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<style scoped>
.categories-view {
  min-height: 100vh;
  background: var(--color-gray-50);
}

.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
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

/* En escritorio el editor ya está a la vista: el botón sobra */
.page-header .new-trigger {
  display: none;
}

.btn-icon {
  width: 1.125rem;
  height: 1.125rem;
}

.btn-primary,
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
  background: var(--color-primary-deep);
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

.btn-danger:hover:not(:disabled) {
  background: var(--color-error-fill);
}

.btn-danger:disabled {
  opacity: 0.6;
}

.inline-composer {
  margin-bottom: 1rem;
  scroll-margin-top: 5rem;
}

/* La hoja con la lista */
.sheet {
  overflow: clip;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(26, 28, 29, 0.08);
}

.rows {
  margin: 0;
  padding: 0;
  list-style: none;
}

.cat-row {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.25rem;
  padding-right: 0.5rem;
  border-top: 1px solid var(--color-line);
  transition: background-color var(--transition-fast);
}

.cat-row:first-child {
  border-top: none;
}

.cat-row:hover {
  background: var(--color-gray-50);
}

.cat-row.is-editing {
  background: var(--color-primary-wash);
}

.cat-main {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 1rem;
  min-width: 0;
  padding: 0.875rem 0.5rem 0.875rem 1rem;
  border: none;
  background: none;
  text-align: left;
  color: inherit;
}

.cat-tile {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 12px;
  font-size: 1.375rem;
  font-weight: 700;
  line-height: 1;
}

.cat-body {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

.pending {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-weight: 600;
  color: var(--color-amber-ink);
}

.pending-icon {
  width: 0.875rem;
  height: 0.875rem;
}

.cat-name {
  overflow: hidden;
  font-size: 1rem;
  font-weight: 600;
  color: var(--color-gray-900);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cat-main:hover .cat-name {
  color: var(--color-primary-ink);
}

.cat-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.5rem;
  font-size: 0.8125rem;
  color: var(--color-gray-500);
}

.chip {
  padding: 0.0625rem 0.4rem;
  border-radius: 6px;
  font-size: 0.75rem;
  font-weight: 600;
}

.chip--overdue {
  background: var(--color-error-wash);
  color: var(--color-error-ink);
}

/* Avance: lo hecho sobre el total, con el color de la categoría */
.progress {
  display: block;
  width: min(240px, 100%);
  height: 4px;
  margin-top: 0.125rem;
  overflow: hidden;
  border-radius: 9999px;
  background: var(--color-surface-muted);
}

.progress-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  transition: width 400ms cubic-bezier(0.16, 1, 0.3, 1);
}

/* Próxima entrega, con la misma cuenta atrás que en Mis tareas */
.cat-next {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  min-width: 4.5rem;
  line-height: 1.1;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.next-value {
  font-size: 1.25rem;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.next-unit {
  font-size: 0.75rem;
  font-weight: 500;
}

.next-none {
  font-size: 0.75rem;
  color: var(--color-gray-500);
}

.tone-overdue { color: var(--color-error-ink); }
.tone-today { color: var(--color-primary-strong); }
.tone-soon { color: var(--color-gray-900); }
.tone-later { color: var(--color-gray-500); }

.cat-actions {
  display: flex;
  gap: 0.125rem;
  opacity: 0;
  transition: opacity var(--transition-fast);
}

.cat-row:hover .cat-actions,
.cat-row:focus-within .cat-actions,
.cat-row.is-editing .cat-actions {
  opacity: 1;
}

.cat-action {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--color-gray-500);
}

.cat-action svg {
  width: 1.125rem;
  height: 1.125rem;
}

.cat-action:hover {
  background: var(--color-surface-muted);
  color: var(--color-gray-900);
}

.cat-action--danger:hover {
  background: var(--color-error-wash);
  color: var(--color-error-ink);
}

.uncategorized {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 0.75rem 1rem;
  border: none;
  border-top: 1px solid var(--color-line);
  background: var(--color-gray-50);
  font-size: 0.875rem;
  color: var(--color-gray-700);
  text-align: left;
}

.uncategorized:hover {
  color: var(--color-primary-ink);
}

/* Vacío: tres atajos de un clic */
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 3rem 1.5rem;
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
  max-width: 42ch;
  margin: 0.5rem 0 1.5rem;
  font-size: 0.875rem;
  color: var(--color-gray-500);
}

.presets {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.5rem;
}

.preset {
  display: inline-flex;
  align-items: center;
  gap: 0.625rem;
  min-height: 2.75rem;
  padding: 0.25rem 1rem 0.25rem 0.375rem;
  border: 1px solid var(--color-gray-300);
  border-radius: 12px;
  background: var(--color-surface);
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-gray-900);
  transition: border-color var(--transition-fast), transform var(--transition-fast), box-shadow var(--transition-fast);
}

.preset:hover:not(:disabled) {
  border-color: var(--color-gray-500);
  box-shadow: 0 4px 10px -4px rgba(26, 28, 29, 0.18);
  transform: translateY(-2px);
}

.preset-tile {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border-radius: 8px;
  font-size: 1.125rem;
}

/* Esqueleto */
.skeleton {
  margin: 0;
  padding: 0;
  list-style: none;
}

.skeleton-row {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.875rem 1rem;
  border-top: 1px solid var(--color-line);
}

.skeleton-row:first-child {
  border-top: none;
}

.sk-tile,
.sk-line {
  background: linear-gradient(90deg, var(--color-surface-muted) 0%, var(--color-gray-50) 50%, var(--color-surface-muted) 100%);
  background-size: 200% 100%;
  animation: shimmer 1.4s ease-in-out infinite;
}

.sk-tile {
  flex-shrink: 0;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 12px;
}

.sk-lines {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.5rem;
}

.sk-line {
  height: 0.75rem;
  border-radius: 6px;
}

.sk-line--short {
  width: 18%;
}

@keyframes shimmer {
  from { background-position: 100% 0; }
  to { background-position: -100% 0; }
}

/* Entradas y salidas de filas */
.row-enter-active,
.row-leave-active {
  transition: opacity 220ms ease-out, transform 220ms cubic-bezier(0.16, 1, 0.3, 1);
}

.row-enter-from,
.row-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.row-move {
  transition: transform 260ms cubic-bezier(0.16, 1, 0.3, 1);
}

/* Modal de confirmación */
.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  place-items: center;
  padding: 1rem;
  padding-top: max(1rem, var(--safe-top));
  background: rgba(26, 28, 29, 0.5);
}

.modal {
  width: min(420px, 100%);
  padding: 1.5rem;
  background: var(--color-surface);
  border-radius: 12px;
  box-shadow: 0 24px 48px -16px rgba(26, 28, 29, 0.35);
}

.modal h3 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--color-gray-900);
  overflow-wrap: anywhere;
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

@media (hover: none) {
  .cat-actions {
    opacity: 1;
  }
}

@media (max-width: 1024px) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
    padding: 1.5rem;
  }

  .page-header .new-trigger {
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

  .new-trigger {
    width: 100%;
  }

  .cat-main {
    gap: 0.75rem;
    padding-left: 0.75rem;
  }

  .cat-tile {
    width: 2.5rem;
    height: 2.5rem;
    font-size: 1.25rem;
  }

  .cat-next {
    min-width: 3rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .row-enter-active,
  .row-leave-active,
  .row-move,
  .progress-fill,
  .preset {
    transition: none;
  }

  .sk-tile,
  .sk-line {
    animation: none;
  }
}
</style>
