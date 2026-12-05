<template>
  <section class="panel">
    <div class="panel-head">
      <h2 class="panel-title">Por categoría</h2>
      <button v-if="filter" type="button" class="link-btn" @click="emit('clear')">
        Ver todas
      </button>
    </div>
    <ul class="breakdown">
      <li v-for="item in items" :key="item.category">
        <button
          type="button"
          class="breakdown-row"
          :class="{ 'is-selected': filter === item.category }"
          :aria-pressed="filter === item.category"
          @click="emit('toggle', item.category)"
        >
          <span class="tile" :style="tileStyle(meta[item.category].color)" aria-hidden="true">
            <component :is="meta[item.category].icon" class="tile-glyph" />
          </span>
          <span class="breakdown-body">
            <span class="breakdown-line">
              <span class="breakdown-name">{{ meta[item.category].name }}</span>
              <span class="breakdown-amount">{{ formatMoney(item.amount) }}</span>
            </span>
            <span class="breakdown-line breakdown-meta">
              <span class="bar"><span class="bar-fill" :style="{ width: `${item.share}%` }"></span></span>
              <span>{{ item.percent }} %</span>
            </span>
          </span>
        </button>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { tileStyle } from '@/utils/categoryColor'
import { EXPENSE_CATEGORY_META as meta, formatMoney, type ExpenseCategory } from '@/utils/expenses'
import type { CategoryShare } from '@/utils/expenseStats'

/** Gasto por categoría; pulsar una fila filtra la lista. */
defineProps<{
  items: CategoryShare[]
  filter: ExpenseCategory | null
}>()

const emit = defineEmits<{
  toggle: [category: ExpenseCategory]
  clear: []
}>()
</script>

<style scoped src="./expenses-ui.css"></style>

<style scoped>
/* Por categoría */
.breakdown {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0 -0.75rem;
  padding: 0;
  list-style: none;
}

.breakdown-row {
  display: flex;
  align-items: center;
  gap: 0.875rem;
  width: 100%;
  padding: 0.5rem 0.75rem;
  border: 1px solid transparent;
  border-radius: 10px;
  background: none;
  text-align: left;
  color: inherit;
  cursor: pointer;
  transition: background-color var(--transition-fast), border-color var(--transition-fast);
}

.breakdown-row:hover {
  background: var(--color-gray-50);
}

.breakdown-row.is-selected {
  border-color: var(--color-primary-tint);
  background: var(--color-primary-wash);
}

.breakdown-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.375rem;
  min-width: 0;
}

.breakdown-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.breakdown-name {
  font-weight: 600;
  color: var(--color-gray-900);
}

.breakdown-amount {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.breakdown-meta {
  font-size: 0.8125rem;
  color: var(--color-gray-500);
  font-variant-numeric: tabular-nums;
}

.bar {
  flex: 1;
  height: 0.375rem;
  overflow: hidden;
  border-radius: 9999px;
  background: var(--color-surface-muted);
}

.bar-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--color-primary);
  transition: width 400ms cubic-bezier(0.16, 1, 0.3, 1);
}


@media (prefers-reduced-motion: reduce) {
  .bar-fill {
    transition: none;
  }
}
</style>
