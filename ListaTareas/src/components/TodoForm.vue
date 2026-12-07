<template>
  <div class="todo-form-overlay" @click.self="$emit('close')">
    <div class="todo-form" role="dialog" aria-modal="true" aria-labelledby="todo-form-title">
      <div class="form-header">
        <h2 id="todo-form-title">{{ isEditing ? 'Editar Tarea' : 'Nueva Tarea' }}</h2>
        <button type="button" @click="$emit('close')" class="btn-close" aria-label="Cerrar el formulario">
          <XMarkIcon class="close-icon" aria-hidden="true" />
        </button>
      </div>

      <form @submit.prevent="handleSubmit">
        <AIErrorNotice :info="aiError" />

        <div class="form-group">
          <label for="title">Título *</label>
          <div class="input-with-actions">
            <input 
              type="text" 
              id="title" 
              v-model="formData.title" 
              required
              placeholder="¿Qué necesitas hacer?"
            />
            <button 
              v-if="formData.title && formData.title.length < 20"
              type="button" 
              @click="expandTask"
              :disabled="isExpanding"
              class="btn-inline-action"
              title="Expandir tarea vaga con IA"
              aria-label="Expandir la tarea con IA"
            >
              <svg v-if="!isExpanding" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              <span v-else class="spinner-small"></span>
              ✨
            </button>
          </div>
        </div>

        <div class="form-group">
          <label for="description">Descripción</label>
          <textarea 
            id="description" 
            v-model="formData.description" 
            rows="3"
            placeholder="Detalles adicionales..."
          ></textarea>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="category">Categoría</label>
            <select id="category" v-model="formData.category_id">
              <option :value="null">Sin categoría</option>
              <option v-for="category in categories" :key="category.id" :value="category.id">
                {{ legacyEmoji(category.icon) ? `${category.icon} ` : '' }}{{ category.name }}
              </option>
            </select>
          </div>

          <div class="form-group">
            <label for="priority">
              Prioridad
              <button 
                v-if="formData.title"
                type="button" 
                @click="suggestPriority"
                :disabled="isSuggesting"
                class="btn-inline-label"
                title="Sugerir prioridad con IA"
              >
                <svg v-if="!isSuggesting" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                <span v-else class="spinner-small"></span>
                ✨ Sugerir
              </button>
            </label>
            <select id="priority" v-model="formData.priority">
              <option value="low">Baja</option>
              <option value="medium">Media</option>
              <option value="high">Alta</option>
              <option value="urgent">Urgente</option>
            </select>
            <div v-if="prioritySuggestion" class="ai-suggestion">
              <span class="suggestion-icon">💡</span>
              <span class="suggestion-text">{{ prioritySuggestion.reasoning }}</span>
              <span class="suggestion-confidence">({{ Math.round(prioritySuggestion.confidence * 100) }}% confianza)</span>
            </div>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="status">Estado</label>
            <select id="status" v-model="formData.status">
              <option value="pending">Pendiente</option>
              <option value="in_progress">En progreso</option>
              <option value="completed">Completada</option>
              <option value="cancelled">Cancelada</option>
            </select>
          </div>

          <div class="form-group">
            <label for="due_date">Fecha límite</label>
            <input 
              type="datetime-local" 
              id="due_date" 
              v-model="formData.due_date"
            />
          </div>
        </div>

        <ReminderPicker v-model="reminders" :due-date="dueDateIso" />

        <div class="form-group">
          <label>
            Etiquetas
            <button 
              v-if="formData.title && selectedTags.length === 0"
              type="button" 
              @click="suggestTagsAI"
              :disabled="isSuggestingTags"
              class="btn-inline-label"
              title="Sugerir tags con IA"
            >
              <svg v-if="!isSuggestingTags" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
              </svg>
              <span v-else class="spinner-small"></span>
              ✨ Sugerir
            </button>
          </label>
          <div class="tags-input">
            <div class="selected-tags">
              <span v-for="tag in selectedTags" :key="tag.id" class="tag">
                {{ tag.name }}
                <button type="button" @click="removeTag(tag.id)" :aria-label="`Quitar la etiqueta ${tag.name}`">
                  <XMarkIcon class="tag-remove-icon" aria-hidden="true" />
                </button>
              </span>
            </div>
            <input 
              type="text" 
              v-model="tagInput"
              @keydown.enter.prevent="addTag"
              placeholder="Agregar etiqueta (Enter)"
            />
          </div>
          <div v-if="suggestedTagsAI.length > 0" class="ai-suggestion-tags">
            <span class="suggestion-label">💡 Sugeridas:</span>
            <button 
              v-for="tag in suggestedTagsAI" 
              :key="tag"
              type="button"
              @click="addSuggestedTag(tag)"
              class="suggested-tag-btn"
            >
              + {{ tag }}
            </button>
          </div>
        </div>

        <div class="form-actions">
          <button type="button" @click="$emit('close')" class="btn btn-secondary" :disabled="loading">
            Cancelar
          </button>
          <button type="submit" class="btn btn-primary" :disabled="loading">
            {{ loading ? 'Guardando...' : (isEditing ? 'Actualizar' : 'Crear') }}
          </button>
        </div>
        
        <!-- Advertencia visible cuando está guardando -->
        <div v-if="loading" class="saving-warning">
          ⚠️ Guardando... No cierres ni cambies de pestaña
        </div>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useCategoriesStore } from '../stores/categories'
import { legacyEmoji } from '../utils/categoryIcons'
import { useTagsStore } from '../stores/tags'
import { useSmartPriority } from '../composables/useSmartPriority'
import { useTaskExpander } from '../composables/useTaskExpander'
import { useSmartTags } from '../composables/useSmartTags'
import AIErrorNotice from './AIErrorNotice.vue'
import ReminderPicker from './todos/ReminderPicker.vue'
import { parseReminders, type TodoReminder } from '../utils/reminders'
import { useEscapeKey } from '../composables/useEscapeKey'
import type { TodoWithRelations, TodoInsert, TodoUpdate, Tag } from '../interfaces'
import { XMarkIcon } from '@heroicons/vue/24/outline'

interface Props {
  todo?: TodoWithRelations | null
  /** Valores iniciales de una tarea nueva (p. ej. algo compartido desde otra app) */
  initial?: { title: string; description: string | null; due_date?: string | null } | null
}

const props = defineProps<Props>()

const emit = defineEmits<{
  close: []
  submit: [data: TodoInsert | TodoUpdate]
}>()

const categoriesStore = useCategoriesStore()
const tagsStore = useTagsStore()

// Composables de IA
const { suggestion: prioritySuggestion, isSuggesting, suggest: suggestPriorityAI, errorInfo: priorityError } = useSmartPriority()
const { expandedTask, isExpanding, expand, errorInfo: expandError } = useTaskExpander()
const { suggestedTags: suggestedTagsAI, isSuggesting: isSuggestingTags, suggest: suggestTagsFromAI, errorInfo: tagsError } = useSmartTags()

// Antes un fallo de estos botones de IA no se veía: ahora se avisa arriba del formulario
const aiError = computed(() => expandError.value ?? priorityError.value ?? tagsError.value)

// Usar el loading del store de todos para sincronización global
import { useTodosStore } from '../stores/todos'
const todosStore = useTodosStore()
const loading = computed(() => todosStore.loading)

const tagInput = ref('')
const selectedTags = ref<Tag[]>([])

const isEditing = computed(() => !!props.todo)

// Recordatorios elegidos (todos.reminders); van con la tarea al guardarla
const reminders = ref<TodoReminder[]>([])
const dueDateIso = computed(() => {
  const value = formData.value.due_date
  if (!value) return null
  const time = Date.parse(value)
  return Number.isNaN(time) ? null : new Date(time).toISOString()
})

const formData = ref<TodoInsert | TodoUpdate>({
  title: '',
  description: null,
  category_id: null,
  priority: 'medium',
  status: 'pending',
  due_date: null
})

const categories = computed(() => categoriesStore.categories)

// Helper para convertir fecha ISO a formato datetime-local
function formatDateForInput(isoDate: string | null): string | null {
  if (!isoDate) return null
  // Remover la timezone y convertir a formato yyyy-MM-ddTHH:mm
  const date = new Date(isoDate)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day}T${hours}:${minutes}`
}

// Escape cierra el formulario; al abrirlo, el foco va al título
useEscapeKey(() => emit('close'))

onMounted(() => {
  document.getElementById('title')?.focus()
  // Cargar categorías y tags en paralelo sin bloquear
  if (categoriesStore.categories.length === 0) {
    categoriesStore.fetchCategories()
  }
  if (tagsStore.tags.length === 0) {
    tagsStore.fetchTags()
  }

  // Inicializar el formulario si hay un todo
  if (props.todo) {
    formData.value = {
      title: props.todo.title,
      description: props.todo.description,
      category_id: props.todo.category_id,
      priority: props.todo.priority,
      status: props.todo.status,
      due_date: formatDateForInput(props.todo.due_date)
    }
    selectedTags.value = [...(props.todo.tags || [])]
    reminders.value = parseReminders(props.todo.reminders)
  } else if (props.initial) {
    formData.value = { ...formData.value, ...props.initial }
  }
})

watch(() => props.todo, (newTodo) => {
  if (newTodo) {
    formData.value = {
      title: newTodo.title,
      description: newTodo.description,
      category_id: newTodo.category_id,
      priority: newTodo.priority,
      status: newTodo.status,
      due_date: formatDateForInput(newTodo.due_date)
    }
    selectedTags.value = [...(newTodo.tags || [])]
    reminders.value = parseReminders(newTodo.reminders)
  }
})

async function addTag() {
  if (!tagInput.value.trim()) return

  const tagName = tagInput.value.trim()
  
  // Check if tag already selected
  if (selectedTags.value.find(t => t.name.toLowerCase() === tagName.toLowerCase())) {
    tagInput.value = ''
    return
  }

  // Find existing tag or create new one
  let tag = tagsStore.tags.find(t => t.name.toLowerCase() === tagName.toLowerCase())
  
  if (!tag) {
    const result = await tagsStore.createTag(tagName)
    if (result && result.data) {
      tag = result.data
    }
  }

  if (tag) {
    selectedTags.value.push(tag)
  }

  tagInput.value = ''
}

function removeTag(tagId: string) {
  selectedTags.value = selectedTags.value.filter(t => t.id !== tagId)
}

async function handleSubmit() {
  try {
    // Convertir la fecha de vuelta a formato ISO si existe
    const dueDate = formData.value.due_date 
      ? new Date(formData.value.due_date).toISOString() 
      : null
    
    // Incluir las tags seleccionadas en los datos
    const dataToSubmit = {
      ...formData.value,
      due_date: dueDate,
      reminders: reminders.value,
      tags: selectedTags.value
    }
    
    await emit('submit', dataToSubmit)
  } catch (err) {
    console.error('Error en handleSubmit:', err)
  }
}

// Funciones de IA
async function suggestPriority() {
  if (!formData.value.title) return
  
  await suggestPriorityAI(
    formData.value.title,
    formData.value.due_date || undefined,
    formData.value.description || undefined
  )
  
  // Si hay sugerencia, aplicarla automáticamente
  if (prioritySuggestion.value) {
    formData.value.priority = prioritySuggestion.value.suggested
  }
}

async function expandTask() {
  if (!formData.value.title) return
  
  await expand(formData.value.title)
  
  // Aplicar la tarea expandida
  if (expandedTask.value) {
    formData.value.title = expandedTask.value.title
    formData.value.description = expandedTask.value.description
    
    // Agregar tags sugeridos
    if (expandedTask.value.suggestedTags) {
      for (const tagName of expandedTask.value.suggestedTags) {
        await addTagByName(tagName)
      }
    }
  }
}

async function suggestTagsAI() {
  if (!formData.value.title) return
  
  await suggestTagsFromAI(
    formData.value.title,
    formData.value.description || undefined
  )
}

async function addSuggestedTag(tagName: string) {
  await addTagByName(tagName)
  // Remover de la lista de sugeridos
  suggestedTagsAI.value = suggestedTagsAI.value.filter(t => t !== tagName)
}

async function addTagByName(tagName: string) {
  // Check if tag already selected
  if (selectedTags.value.find(t => t.name.toLowerCase() === tagName.toLowerCase())) {
    return
  }

  // Find existing tag or create new one
  let tag = tagsStore.tags.find(t => t.name.toLowerCase() === tagName.toLowerCase())
  
  if (!tag) {
    const result = await tagsStore.createTag(tagName)
    if (result && result.data) {
      tag = result.data
    }
  }

  if (tag) {
    selectedTags.value.push(tag)
  }
}
</script>

<style scoped>
.todo-form-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 1rem;
  padding-top: max(1rem, var(--safe-top));
}

.todo-form {
  background: var(--color-surface);
  border-radius: 12px;
  width: 100%;
  max-width: 600px;
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1);
}

.form-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1.5rem;
  border-bottom: 1px solid var(--color-line);
}

.form-header h2 {
  margin: 0;
  font-size: 1.5rem;
  color: var(--color-gray-900);
}

.btn-close {
  background: none;
  border: none;
  cursor: pointer;
  color: var(--color-gray-500);
  padding: 0.5rem;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}

.close-icon {
  width: 1.5rem;
  height: 1.5rem;
}

.btn-close:hover {
  color: var(--color-gray-900);
}

form {
  padding: 1.5rem;
}

.form-group {
  margin-bottom: 1.5rem;
}

.form-group label {
  display: block;
  margin-bottom: 0.5rem;
  font-weight: 500;
  color: var(--color-gray-700);
}

.form-group input[type="text"],
.form-group input[type="datetime-local"],
.form-group textarea,
.form-group select {
  width: 100%;
  padding: 0.75rem;
  border: 1px solid var(--color-gray-300);
  border-radius: 6px;
  font-size: 1rem;
  font-family: inherit;
  transition: border-color 0.2s;
}

.form-group input:focus,
.form-group textarea:focus,
.form-group select:focus {
  outline: none;
  border-color: var(--color-accent);
  box-shadow: 0 0 0 3px var(--color-accent-wash);
}

.form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1rem;
}

.tags-input {
  border: 1px solid var(--color-gray-300);
  border-radius: 6px;
  padding: 0.5rem;
}

.selected-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}

.tag {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.25rem 0.75rem;
  background: var(--color-accent-wash);
  color: var(--color-accent-ink);
  border-radius: 9999px;
  font-size: 0.875rem;
}

.tag button {
  background: none;
  border: none;
  padding: 0;
  margin-left: 0.25rem;
  cursor: pointer;
  color: var(--color-accent-ink);
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}

.tag-remove-icon {
  width: 0.875rem;
  height: 0.875rem;
}

.tags-input input {
  width: 100%;
  border: none;
  padding: 0.5rem;
  font-size: 1rem;
}

.tags-input input:focus {
  outline: none;
}

/* El campo de etiquetas no tiene borde propio: el foco se marca en su contenedor */
.tags-input:focus-within {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 3px var(--color-accent-wash);
}

.form-actions {
  display: flex;
  gap: 1rem;
  justify-content: flex-end;
  margin-top: 2rem;
  padding-top: 1.5rem;
  border-top: 1px solid var(--color-line);
}

.btn {
  padding: 0.75rem 1.5rem;
  border: none;
  border-radius: 6px;
  font-size: 1rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-primary {
  background: var(--color-primary-strong);
  color: white;
}

.btn-primary:hover:not(:disabled) {
  background: var(--color-primary-deep);
}

.btn-secondary {
  background: var(--color-surface-muted);
  color: var(--color-gray-700);
}

.btn-secondary:hover {
  background: var(--color-line);
}

.saving-warning {
  margin-top: 1rem;
  padding: 0.75rem;
  background: var(--color-amber-wash);
  border: 1px solid var(--color-amber);
  border-radius: 6px;
  color: var(--color-amber-ink);
  font-weight: 500;
  text-align: center;
  animation: pulse 2s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.7; }
}

/* Estilos para funcionalidades de IA */
.input-with-actions {
  position: relative;
  display: flex;
  gap: 0.5rem;
}

.input-with-actions input {
  flex: 1;
}

.btn-inline-action,
.btn-inline-label {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.5rem 0.75rem;
  background: var(--color-accent-wash);
  color: var(--color-accent-ink);
  border: 1px solid var(--color-accent-tint);
  border-radius: 6px;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s ease;
  white-space: nowrap;
}

.btn-inline-action {
  position: absolute;
  right: 0.5rem;
  top: 50%;
  transform: translateY(-50%);
  padding: 0.375rem 0.625rem;
}

.btn-inline-label {
  margin-left: 0.5rem;
  font-size: 0.75rem;
  padding: 0.25rem 0.5rem;
}

.btn-inline-action:hover:not(:disabled),
.btn-inline-label:hover:not(:disabled) {
  background: var(--color-accent-hover);
}

.btn-inline-action:disabled,
.btn-inline-label:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}

.btn-inline-action svg,
.btn-inline-label svg {
  width: 14px;
  height: 14px;
}

.spinner-small {
  width: 12px;
  height: 12px;
  border: 2px solid color-mix(in srgb, currentColor 25%, transparent);
  border-top-color: currentColor;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.ai-suggestion {
  margin-top: 0.5rem;
  padding: 0.75rem;
  background: var(--color-amber-wash);
  border: 1px solid var(--color-amber-tint);
  border-radius: 6px;
  font-size: 0.875rem;
}

.suggestion-icon {
  font-size: 1rem;
  margin-right: 0.5rem;
}

.suggestion-text {
  color: var(--color-amber-ink);
  font-weight: 500;
}

.suggestion-confidence {
  color: var(--color-gray-500);
  font-size: 0.75rem;
  margin-left: 0.5rem;
}

.ai-suggestion-tags {
  margin-top: 0.75rem;
  padding: 0.75rem;
  background: var(--color-success-wash);
  border: 1px solid var(--color-success-tint);
  border-radius: 6px;
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}

.suggestion-label {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-success-ink);
}

.suggested-tag-btn {
  padding: 0.375rem 0.75rem;
  background: var(--color-surface);
  color: var(--color-success-strong);
  border: 1px solid var(--color-success);
  border-radius: 9999px;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}

.suggested-tag-btn:hover {
  background: var(--color-success-strong);
  color: white;
  transform: translateY(-2px);
  box-shadow: 0 4px 8px rgba(16, 185, 129, 0.2);
}

@media (max-width: 640px) {
  .form-row {
    grid-template-columns: 1fr;
  }
  
  .btn-inline-action {
    position: static;
    transform: none;
    margin-top: 0.5rem;
  }
  
  .input-with-actions {
    flex-direction: column;
  }
}
</style>
