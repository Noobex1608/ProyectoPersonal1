<template>
  <section class="sheet" aria-live="polite" :aria-busy="loading">
    <!-- Primera carga: filas de esqueleto en lugar de un spinner -->
    <ul v-if="loading" class="skeleton" aria-label="Cargando tareas">
      <li v-for="n in 5" :key="n" class="skeleton-row">
        <span class="sk-dot"></span>
        <span class="sk-line" :style="{ width: `${40 + ((n * 17) % 40)}%` }"></span>
        <span class="sk-num"></span>
      </li>
    </ul>

    <div v-else-if="groups.length === 0" class="empty">
      <component :is="empty.icon" class="empty-icon" aria-hidden="true" />
      <p class="empty-title">{{ empty.title }}</p>
      <p class="empty-text">{{ empty.text }}</p>
      <button v-if="empty.action" type="button" class="btn-secondary" @click="empty.action.run">
        {{ empty.action.label }}
      </button>
    </div>

    <template v-else>
      <div v-if="completedCount > 0" class="done-bar">
        <span>{{ completedCount }} {{ completedCount === 1 ? 'tarea hecha' : 'tareas hechas' }}</span>
        <button type="button" class="btn-text-danger" @click="emit('delete-completed')">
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
            @toggle="(id: string) => emit('toggle', id)"
            @edit="(todo: TodoWithRelations) => emit('edit', todo)"
            @delete="(id: string) => emit('delete', id)"
          />
        </TransitionGroup>
      </section>
    </template>
  </section>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import { TrashIcon } from '@heroicons/vue/24/outline'
import TaskRow from '@/components/TaskRow.vue'
import type { TodoWithRelations } from '@/interfaces'
import type { TodoGroup } from '@/utils/todoGroups'

export interface EmptyState {
  icon: Component
  title: string
  text: string
  action: { label: string; run: () => void } | null
}

/**
 * La hoja de tareas con el riel de días. `completedCount` > 0 muestra la barra
 * para borrar las completadas.
 */
defineProps<{
  loading: boolean
  groups: TodoGroup<TodoWithRelations>[]
  empty: EmptyState
  completedCount: number
}>()

const emit = defineEmits<{
  toggle: [id: string]
  edit: [todo: TodoWithRelations]
  delete: [id: string]
  'delete-completed': []
}>()
</script>

<style scoped src="./todos-ui.css"></style>

<style scoped>
/* La hoja con el riel */
.sheet {
  overflow: clip;
  background: var(--color-surface);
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
  border: 2px solid var(--color-surface);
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
  background: var(--color-surface);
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

@media (max-width: 640px) {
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
