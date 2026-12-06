<template>
  <section class="next" aria-labelledby="next-title">
    <div class="next-head">
      <h2 id="next-title">Lo próximo</h2>
      <RouterLink v-if="overdueCount > 1" to="/todos" class="next-alert">
        {{ overdueCount }} atrasadas
      </RouterLink>
    </div>

    <p v-if="loading && !todo" class="next-empty">Buscando qué toca…</p>

    <template v-else-if="todo">
      <p class="next-task">{{ todo.title }}</p>
      <p class="next-meta">
        <span class="next-due" :class="`tone-${due.tone}`">{{ due.long }}</span>
        <span v-if="todo.category" class="next-cat">
          <span class="cat-dot" :style="{ background: todo.category.color }" aria-hidden="true"></span>
          {{ todo.category.name }}
        </span>
      </p>

      <div class="next-actions">
        <RouterLink v-if="pomodoro.running" to="/study-mode" class="btn btn-primary">
          <ClockIcon class="btn-icon" aria-hidden="true" />
          Pomodoro en marcha · {{ pomodoro.display }}
        </RouterLink>
        <button v-else type="button" class="btn btn-primary" @click="startFocus">
          <PlayIcon class="btn-icon" aria-hidden="true" />
          Estudiar 25 min
        </button>
        <button type="button" class="btn btn-secondary" @click="emit('complete', todo.id)">
          <CheckIcon class="btn-icon" aria-hidden="true" />
          Ya la hice
        </button>
      </div>

      <p v-if="pomodoro.completed > 0" class="next-note">
        Llevas {{ pomodoro.completed }} {{ pomodoro.completed === 1 ? 'bloque' : 'bloques' }} de estudio en este ciclo.
      </p>
    </template>

    <div v-else class="next-empty">
      <p>No te queda nada pendiente. Apunta lo siguiente cuando llegue.</p>
      <RouterLink to="/todos?new=1" class="btn btn-secondary">
        <PlusIcon class="btn-icon" aria-hidden="true" />
        Nueva tarea
      </RouterLink>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { CheckIcon, ClockIcon, PlayIcon, PlusIcon } from '@heroicons/vue/24/outline'
import { usePomodoroStore } from '@/stores/pomodoro'
import { dueInfo } from '@/utils/due'
import type { TodoWithRelations } from '@/interfaces'

/**
 * En el inicio, lo que hay que hacer ahora: la tarea que vence antes, con un
 * botón para empezar un Pomodoro con ella y otro para darla por hecha.
 */

const props = defineProps<{
  todo: TodoWithRelations | null
  overdueCount: number
  loading: boolean
}>()

const emit = defineEmits<{ complete: [id: string] }>()

const pomodoro = usePomodoroStore()
const due = computed(() => dueInfo(props.todo?.due_date ?? null))

function startFocus() {
  if (!props.todo) return
  // La barra del Pomodoro muestra en qué se está
  pomodoro.setLabel(props.todo.title)
  if (pomodoro.isBreak) pomodoro.reset()
  pomodoro.start()
}
</script>

<style scoped>
.next {
  margin-bottom: 2rem;
  padding: 1.25rem 1.5rem 1.5rem;
  background: var(--color-surface);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.next-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 0.75rem;
}

.next-head h2 {
  margin: 0;
  font-size: 0.8125rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color-gray-500);
}

.next-alert {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-error-ink);
  text-decoration: none;
}

.next-alert:hover {
  text-decoration: underline;
}

.next-task {
  margin: 0;
  font-size: 1.375rem;
  font-weight: 700;
  line-height: 1.25;
  color: var(--color-gray-900);
  overflow-wrap: anywhere;
}

.next-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 1rem;
  margin: 0.375rem 0 1.125rem;
  font-size: 0.9375rem;
  color: var(--color-gray-600);
}

.next-due {
  font-weight: 600;
}

.tone-late {
  color: var(--color-error-ink);
}

.tone-soon {
  color: var(--color-amber-ink);
}

.tone-later,
.tone-none {
  color: var(--color-gray-600);
}

.next-cat {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
}

.cat-dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
}

.next-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  min-height: 2.75rem;
  padding: 0 1.125rem;
  border: 1px solid transparent;
  border-radius: 8px;
  font: inherit;
  font-size: 0.9375rem;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  transition: background var(--transition-fast), border-color var(--transition-fast);
}

.btn-primary {
  background: var(--color-primary-strong);
  color: #fff;
  font-variant-numeric: tabular-nums;
}

.btn-primary:hover {
  background: var(--color-primary-deep);
}

.btn-secondary {
  background: var(--color-surface);
  border-color: var(--color-gray-300);
  color: var(--color-gray-800);
}

.btn-secondary:hover {
  border-color: var(--color-primary-tint);
  background: var(--color-primary-wash);
  color: var(--color-primary-ink);
}

.btn:focus-visible {
  outline: 2px solid var(--color-primary-strong);
  outline-offset: 2px;
}

.btn-icon {
  width: 1.125rem;
  height: 1.125rem;
}

.next-note {
  margin: 0.875rem 0 0;
  font-size: 0.875rem;
  color: var(--color-gray-600);
}

.next-empty {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1rem;
  margin: 0;
  color: var(--color-gray-600);
}

.next-empty p {
  margin: 0;
}

@media (max-width: 480px) {
  .next {
    padding: 1.125rem 1.125rem 1.25rem;
  }

  .next-actions .btn {
    flex: 1 1 100%;
  }
}
</style>
