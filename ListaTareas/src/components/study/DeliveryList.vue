<template>
  <ul class="delivery-list">
    <li v-for="todo in deliveries" :key="todo.id">
      <button
        type="button"
        class="delivery"
        :class="{ selected: selectedId === todo.id }"
        :aria-pressed="selectedId === todo.id"
        @click="emit('select', todo.id)"
      >
        <span class="delivery-title">{{ todo.title }}</span>
        <span class="delivery-meta">
          <span class="delivery-sub">{{ todo.category?.name ?? dueInfo(todo.due_date).date }}</span>
          <span class="status-chip" :class="dueInfo(todo.due_date).tone">{{ dueInfo(todo.due_date).short }}</span>
        </span>
      </button>
    </li>
    <li>
      <button
        type="button"
        class="delivery delivery-other"
        :class="{ selected: selectedId === otherId }"
        :aria-pressed="selectedId === otherId"
        @click="emit('select', otherId)"
      >
        <PlusIcon class="other-icon" />
        <span class="delivery-title">Otro tema</span>
      </button>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { PlusIcon } from '@heroicons/vue/24/outline'
import { dueInfo } from '@/utils/due'
import type { TodoWithRelations } from '@/interfaces'

/** Entregas pendientes más la opción «Otro tema» (con id `otherId`). */
defineProps<{
  deliveries: TodoWithRelations[]
  selectedId: string | null
  otherId: string
}>()

const emit = defineEmits<{ select: [id: string] }>()
</script>

<style scoped src="./study-ui.css"></style>

<style scoped>
/* Entregas */

.delivery-list {
  list-style: none;
}

.delivery {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  width: 100%;
  padding: 0.875rem 1.25rem;
  border: none;
  border-bottom: 1px solid var(--color-line);
  background: var(--color-surface);
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition: background var(--transition-fast);
}

.delivery:hover {
  background: var(--color-gray-50);
}

.delivery.selected {
  background: var(--color-primary-wash);
}

.delivery-title {
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.35;
  color: var(--color-gray-900);
}

.delivery.selected .delivery-title {
  color: var(--color-primary-ink);
}

.delivery-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.delivery-sub {
  font-size: 0.75rem;
  color: var(--color-gray-600);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.delivery-other {
  flex-direction: row;
  align-items: center;
  gap: 0.5rem;
}

.delivery-other .delivery-title {
  font-size: 0.875rem;
  color: var(--color-primary-ink);
}

.other-icon {
  width: 1rem;
  height: 1rem;
  color: var(--color-primary-ink);
}

/* En el móvil las entregas son una tira horizontal */
@media (max-width: 899px) {
  .delivery-list {
    display: flex;
    gap: 0.5rem;
    padding: 0.75rem 1rem;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scroll-padding-inline: 1rem;
    scrollbar-width: none;
  }

  .delivery-list::-webkit-scrollbar {
    display: none;
  }

  .delivery-list > li {
    flex: 0 0 15rem;
    scroll-snap-align: start;
  }

  .delivery-list > li:last-child {
    flex-basis: auto;
  }

  .delivery {
    height: 100%;
    padding: 0.75rem;
    border: 1px solid var(--color-line);
    border-radius: 12px;
  }

  .delivery.selected {
    border-color: var(--color-primary-tint);
  }

  .delivery-other {
    padding: 0.75rem 1rem;
  }
}
</style>
