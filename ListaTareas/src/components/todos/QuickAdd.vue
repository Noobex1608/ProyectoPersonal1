<template>
  <form class="quick-add" @submit.prevent="add">
    <label for="quick-add-title" class="visually-hidden">Apunta una tarea</label>
    <input
      id="quick-add-title"
      v-model="title"
      type="text"
      class="quick-input"
      placeholder="Apunta una tarea y pulsa Enter"
      maxlength="200"
      autocomplete="off"
    />
    <label for="quick-add-when" class="visually-hidden">Para cuándo</label>
    <select id="quick-add-when" v-model="when" class="quick-when">
      <option value="none">Sin fecha</option>
      <option value="today">Hoy</option>
      <option value="tomorrow">Mañana</option>
    </select>
    <button type="submit" class="btn-secondary quick-submit" :disabled="!title.trim() || saving">
      {{ saving ? 'Añadiendo…' : 'Añadir' }}
    </button>
  </form>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { addDays, endOfDay } from 'date-fns'
import { useTodosStore } from '@/stores/todos'
import { useToast } from '@/composables/useToast'
import type { TodoInsert } from '@/interfaces'

/** Apuntar una tarea en una línea. Con `categoryId` se guarda en esa categoría. */
const props = defineProps<{ categoryId: string | null }>()

const todosStore = useTodosStore()
const { success, error, info } = useToast()

const title = ref('')
const when = ref<'none' | 'today' | 'tomorrow'>('none')
const saving = ref(false)

async function add() {
  const value = title.value.trim()
  if (!value || saving.value) return

  let dueDate: string | null = null
  if (when.value === 'today') dueDate = endOfDay(new Date()).toISOString()
  if (when.value === 'tomorrow') dueDate = endOfDay(addDays(new Date(), 1)).toISOString()

  saving.value = true
  const result = await todosStore.createTodo({
    title: value,
    due_date: dueDate,
    priority: 'medium',
    status: 'pending',
    category_id: props.categoryId
  } as TodoInsert)
  saving.value = false

  if (result.success) {
    title.value = ''
    if (result.queued) info('Sin conexión: la tarea queda en el teléfono y se subirá al volver la red')
    else success('Tarea apuntada')
  } else {
    error(result.error || 'No se pudo guardar la tarea')
  }
}
</script>

<style scoped src="./todos-ui.css"></style>

<style scoped>
/* Apuntar rápido */
.quick-add {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 0.5rem;
  margin-bottom: 1rem;
  padding: 0.375rem;
  background: var(--color-surface);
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

@media (max-width: 640px) {
  .quick-add {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .quick-submit {
    grid-column: 1 / -1;
  }
}
</style>
