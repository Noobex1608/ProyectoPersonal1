<template>
  <li
    class="task-row"
    :class="{ 'is-done': isDone, 'is-urgent': todo.priority === 'urgent' && !isDone }"
  >
    <button
      type="button"
      class="task-check"
      :class="{ checked: isDone }"
      :aria-pressed="isDone"
      :aria-label="isDone ? `Marcar «${todo.title}» como pendiente` : `Completar «${todo.title}»`"
      @click="$emit('toggle', todo.id)"
    >
      <CheckIcon class="task-check-icon" aria-hidden="true" />
    </button>

    <button type="button" class="task-main" @click="$emit('edit', todo)">
      <span class="task-title">{{ todo.title }}</span>
      <span v-if="hasMeta" class="task-meta">
        <span v-if="todo.status === 'in_progress'" class="chip chip--progress">En curso</span>
        <span v-if="showPriority" class="chip" :class="`chip--${todo.priority}`">{{ PRIORITY_LABEL[todo.priority] }}</span>
        <span v-if="todo.category" class="meta-item">
          <span class="category-dot" :style="{ backgroundColor: todo.category.color }" aria-hidden="true"></span>
          {{ todo.category.name }}
        </span>
        <span v-if="subtaskTotal" class="meta-item">
          <ListBulletIcon class="meta-icon" aria-hidden="true" />
          {{ subtaskDone }}/{{ subtaskTotal }}
        </span>
        <span v-if="nextReminder" class="meta-item" :title="`Próximo recordatorio: ${nextReminderTitle}`">
          <BellAlertIcon class="meta-icon" aria-hidden="true" />
          <span class="sr-only">Recordatorio:</span>
          {{ nextReminderShort }}
        </span>
        <span v-if="todo.moodle_uid" class="meta-item">Moodle</span>
        <span v-if="isLocal" class="meta-item meta-pending" title="Se subirá cuando vuelva la conexión">
          <CloudArrowUpIcon class="meta-icon" aria-hidden="true" />
          Sin subir
        </span>
      </span>
    </button>

    <span class="task-countdown" :class="`tone-${countdown.tone}`" :title="countdown.title">
      <span class="countdown-value">{{ countdown.value }}</span>
      <span v-if="countdown.unit" class="countdown-unit">{{ countdown.unit }}</span>
    </span>

    <span class="task-actions">
      <button type="button" class="task-action" :aria-label="`Editar «${todo.title}»`" @click="$emit('edit', todo)">
        <PencilSquareIcon aria-hidden="true" />
      </button>
      <button type="button" class="task-action task-action--danger" :aria-label="`Eliminar «${todo.title}»`" @click="$emit('delete', todo.id)">
        <TrashIcon aria-hidden="true" />
      </button>
    </span>
  </li>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { differenceInCalendarDays, format } from 'date-fns'
import { es } from 'date-fns/locale'
import { CheckIcon, PencilSquareIcon, TrashIcon, ListBulletIcon, CloudArrowUpIcon, BellAlertIcon } from '@heroicons/vue/24/outline'
import { nextReminderTime } from '@/utils/reminders'
import { useTodosStore } from '@/stores/todos'
import type { TodoWithRelations, Priority } from '../interfaces'

const props = defineProps<{ todo: TodoWithRelations }>()

defineEmits<{
  toggle: [id: string]
  edit: [todo: TodoWithRelations]
  delete: [id: string]
}>()

const PRIORITY_LABEL: Record<Priority, string> = {
  low: 'Baja',
  medium: 'Media',
  high: 'Alta',
  urgent: 'Urgente'
}

const isDone = computed(() => props.todo.status === 'completed')

// Baja y media son lo normal: solo se señala lo que pide atención
const showPriority = computed(() => !isDone.value && (props.todo.priority === 'high' || props.todo.priority === 'urgent'))

const subtaskTotal = computed(() => props.todo.subtasks?.length ?? 0)
const subtaskDone = computed(() => props.todo.subtasks?.filter(s => s.completed).length ?? 0)

// Creada o cambiada sin conexión: aún no está en Supabase
const todosStore = useTodosStore()
const isLocal = computed(() => todosStore.unsyncedIds.has(props.todo.id))

// El próximo recordatorio elegido que aún va a sonar (todos.reminders)
const nextReminder = computed(() => (isDone.value ? null : nextReminderTime(props.todo.reminders, props.todo.due_date)))
const nextReminderShort = computed(() => {
  const at = nextReminder.value
  if (!at) return ''
  return differenceInCalendarDays(at, new Date()) === 0 ? format(at, 'HH:mm') : format(at, 'd MMM HH:mm', { locale: es })
})
const nextReminderTitle = computed(() =>
  nextReminder.value ? format(nextReminder.value, "EEEE d 'de' MMMM, HH:mm", { locale: es }) : ''
)

const hasMeta = computed(() =>
  !!nextReminder.value || props.todo.status === 'in_progress' || showPriority.value || !!props.todo.category || subtaskTotal.value > 0 || !!props.todo.moodle_uid || isLocal.value
)

// La cuenta atrás: cuántos días faltan, en la columna de la derecha
const countdown = computed(() => {
  const { due_date, completed_at } = props.todo

  if (isDone.value) {
    return {
      value: completed_at ? format(new Date(completed_at), 'd MMM', { locale: es }) : '',
      unit: '',
      tone: 'done',
      title: completed_at ? `Completada el ${format(new Date(completed_at), "d 'de' MMMM", { locale: es })}` : 'Completada'
    }
  }
  if (!due_date) return { value: '', unit: '', tone: 'none', title: 'Sin fecha' }

  const due = new Date(due_date)
  const days = differenceInCalendarDays(due, new Date())
  const title = `Entrega: ${format(due, "EEEE d 'de' MMMM", { locale: es })}`

  if (days < 0) return { value: String(-days), unit: -days === 1 ? 'día tarde' : 'días tarde', tone: 'overdue', title }
  if (days === 0) return { value: 'Hoy', unit: '', tone: 'today', title }
  return { value: String(days), unit: days === 1 ? 'día' : 'días', tone: days <= 3 ? 'soon' : 'later', title }
})
</script>

<style scoped>
.task-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.75rem;
  min-height: 3.25rem;
  padding: 0.375rem 0.5rem 0.375rem 0.75rem;
  border-top: 1px solid var(--color-line);
  background: var(--color-surface);
  transition: background-color var(--transition-fast);
}

.task-row:first-child {
  border-top: none;
}

.task-row:hover {
  background: var(--color-gray-50);
}

/* Casilla de completar: un círculo que se llena de verde */
.task-check {
  display: grid;
  place-items: center;
  width: 1.375rem;
  height: 1.375rem;
  padding: 0;
  border: 1.5px solid var(--color-gray-400);
  border-radius: 9999px;
  background: var(--color-surface);
  color: transparent;
  transition: background-color 180ms ease-out, border-color 180ms ease-out, color 180ms ease-out;
}

.task-check:hover {
  border-color: var(--color-success-strong);
  color: var(--color-success-tint);
}

.task-check.checked {
  border-color: var(--color-success-strong);
  background: var(--color-success-strong);
  color: #ffffff;
}

.task-check-icon {
  width: 0.875rem;
  height: 0.875rem;
  stroke-width: 3;
}

.task-check.checked .task-check-icon {
  animation: check-pop 240ms cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes check-pop {
  from { transform: scale(0.4); }
  to { transform: scale(1); }
}

.task-main {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  min-width: 0;
  padding: 0.25rem 0;
  border: none;
  background: none;
  text-align: left;
  color: inherit;
}

.task-title {
  overflow: hidden;
  font-size: 1rem;
  font-weight: 500;
  line-height: 1.35;
  color: var(--color-gray-900);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-main:hover .task-title {
  color: var(--color-accent-ink);
}

.is-done .task-title {
  color: var(--color-gray-500);
  text-decoration: line-through;
  text-decoration-color: var(--color-gray-400);
}

.task-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.75rem;
  font-size: 0.75rem;
  line-height: 1.4;
  color: var(--color-gray-500);
}

.meta-item {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.meta-pending {
  color: var(--color-amber-ink);
  font-weight: 600;
}

.meta-icon {
  width: 0.875rem;
  height: 0.875rem;
}

.category-dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 9999px;
}

.chip {
  padding: 0.0625rem 0.4rem;
  border-radius: 6px;
  font-weight: 600;
}

.chip--high {
  background: var(--color-amber-wash);
  color: var(--color-amber-ink);
}

.chip--urgent {
  background: var(--color-error-wash);
  color: var(--color-error-ink);
}

.chip--progress {
  background: var(--color-surface-muted);
  color: var(--color-gray-700);
}

/* La columna de la cuenta atrás: cifras alineadas, el tono dice la urgencia */
.task-countdown {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  min-width: 4.5rem;
  line-height: 1.1;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.countdown-value {
  font-size: 1.25rem;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.countdown-unit {
  font-size: 0.75rem;
  font-weight: 500;
}

.tone-overdue { color: var(--color-error-ink); }
.tone-today { color: var(--color-amber-ink); }
.tone-soon { color: var(--color-gray-900); }
.tone-later { color: var(--color-gray-500); }

.tone-overdue .countdown-value,
.tone-today .countdown-value {
  font-size: 1.5rem;
}

.tone-later .countdown-value {
  font-weight: 600;
}

.tone-done .countdown-value {
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--color-gray-500);
}

.task-actions {
  display: flex;
  gap: 0.125rem;
  opacity: 0;
  transition: opacity var(--transition-fast);
}

.task-row:hover .task-actions,
.task-row:focus-within .task-actions {
  opacity: 1;
}

.task-action {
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

.task-action svg {
  width: 1.125rem;
  height: 1.125rem;
}

.task-action:hover {
  background: var(--color-surface-muted);
  color: var(--color-gray-900);
}

.task-action--danger:hover {
  background: var(--color-error-wash);
  color: var(--color-error-ink);
}

/* En pantallas táctiles no hay hover: las acciones se ven siempre */
@media (hover: none) {
  .task-actions {
    opacity: 1;
  }
}

@media (max-width: 640px) {
  .task-row {
    gap: 0.625rem;
    padding-left: 0.5rem;
  }

  .task-title {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    white-space: normal;
  }

  .task-actions .task-action:first-child {
    display: none;
  }

  .task-countdown {
    min-width: 3rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .task-check.checked .task-check-icon {
    animation: none;
  }
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}
</style>
