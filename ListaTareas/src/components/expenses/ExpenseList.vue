<template>
  <section class="sheet" :aria-busy="loading">
    <ul v-if="loading" class="skeleton" aria-label="Cargando gastos">
      <li v-for="n in 4" :key="n" class="skeleton-row">
        <span class="sk-tile"></span>
        <span class="sk-lines">
          <span class="sk-line" :style="{ width: `${30 + ((n * 13) % 30)}%` }"></span>
          <span class="sk-line sk-line--short"></span>
        </span>
      </li>
    </ul>

    <div v-else-if="groups.length === 0" class="empty">
      <BanknotesIcon class="empty-icon" aria-hidden="true" />
      <template v-if="filter">
        <p class="empty-title">Nada en {{ meta[filter].name }} en este periodo</p>
        <button type="button" class="btn-ghost" @click="emit('clear-filter')">Ver todas las categorías</button>
      </template>
      <template v-else>
        <p class="empty-title">{{ isCurrentPeriod ? 'Aún no has apuntado gastos' : 'No apuntaste gastos en este periodo' }}</p>
        <p class="empty-text">
          Apúntalos aquí o escríbele al bot de Telegram «gasté 4,50 en almuerzo». También puedes mandarle la foto del ticket.
        </p>
      </template>
    </div>

    <template v-else>
      <div v-for="group in groups" :key="group.day" class="day-group">
        <h3 class="day-heading">
          <span>{{ group.label }}</span>
          <span class="day-total">{{ formatMoney(group.total) }}</span>
        </h3>
        <TransitionGroup tag="ul" name="row" class="rows">
          <li
            v-for="expense in group.items"
            :key="expense.id"
            class="expense-row"
            :class="{ 'is-editing': editingId === expense.id }"
          >
            <button
              type="button"
              class="expense-main"
              :aria-label="`Editar ${nameOf(expense)}, ${formatMoney(expense.amount)}`"
              @click="emit('edit', expense)"
            >
              <span class="tile" :style="tileStyle(meta[expense.category].color)" aria-hidden="true">
                <component :is="meta[expense.category].icon" class="tile-glyph" />
              </span>
              <span class="expense-body">
                <span class="expense-name">{{ nameOf(expense) }}</span>
                <span class="expense-meta">
                  {{ meta[expense.category].name }}
                  <span v-if="expense.source === 'telegram'" class="chip">Telegram</span>
                  <span v-if="expensesStore.unsyncedIds.has(expense.id)" class="pending" title="Se subirá cuando vuelva la conexión">
                    <CloudArrowUpIcon class="pending-icon" aria-hidden="true" />
                    Sin subir
                  </span>
                </span>
              </span>
              <span class="expense-amount">{{ formatMoney(expense.amount) }}</span>
            </button>
            <span class="row-actions">
              <template v-if="confirmingId === expense.id">
                <button type="button" class="btn-danger btn-small" @click="emit('delete', expense)">Eliminar</button>
                <button type="button" class="btn-ghost btn-small" @click="confirmingId = null">No</button>
              </template>
              <template v-else>
                <button
                  type="button"
                  class="icon-btn icon-btn--danger"
                  :aria-label="`Eliminar ${nameOf(expense)}`"
                  @click="confirmingId = expense.id"
                >
                  <TrashIcon class="icon-btn-glyph" aria-hidden="true" />
                </button>
              </template>
            </span>
          </li>
        </TransitionGroup>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { BanknotesIcon, CloudArrowUpIcon, TrashIcon } from '@heroicons/vue/24/outline'
import { useExpensesStore } from '@/stores/expenses'
import { tileStyle } from '@/utils/categoryColor'
import { EXPENSE_CATEGORY_META as meta, formatMoney, type Expense, type ExpenseCategory } from '@/utils/expenses'
import type { DayGroup } from '@/utils/expenseStats'

/** Gastos del periodo agrupados por día, con esqueleto y estado vacío. */
// Gastos apuntados o cambiados sin conexión
const expensesStore = useExpensesStore()

defineProps<{
  loading: boolean
  groups: DayGroup[]
  filter: ExpenseCategory | null
  isCurrentPeriod: boolean
  editingId: string | null
}>()

/** Gasto cuya papelera se pulsó y espera confirmación */
const confirmingId = defineModel<string | null>('confirmingId', { required: true })

const emit = defineEmits<{
  edit: [expense: Expense]
  delete: [expense: Expense]
  'clear-filter': []
}>()

function nameOf(expense: Expense): string {
  return expense.description || meta[expense.category].name
}
</script>

<style scoped src="./expenses-ui.css"></style>

<style scoped>
/* Lista */
.sheet {
  overflow: clip;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(26, 28, 29, 0.08);
}

.day-group + .day-group {
  border-top: 1px solid var(--color-line);
}

.day-heading {
  display: flex;
  justify-content: space-between;
  margin: 0;
  padding: 0.75rem 1rem 0.25rem;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--color-gray-500);
}

.day-total {
  font-variant-numeric: tabular-nums;
}

.rows {
  margin: 0;
  padding: 0 0 0.5rem;
  list-style: none;
}

.expense-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.25rem;
  padding-right: 0.5rem;
  transition: background-color var(--transition-fast);
}

.expense-main {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.875rem;
  min-width: 0;
  padding: 0.5rem 0.25rem 0.5rem 1rem;
  border: none;
  background: none;
  font: inherit;
  text-align: left;
  color: inherit;
  cursor: pointer;
}

.expense-main:hover .expense-name {
  color: var(--color-primary-ink);
}

.expense-row:hover {
  background: var(--color-gray-50);
}

.expense-row.is-editing {
  background: var(--color-primary-wash);
}

.expense-body {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  min-width: 0;
}

.expense-name {
  overflow: hidden;
  font-weight: 600;
  color: var(--color-gray-900);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.expense-meta {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  font-size: 0.8125rem;
  color: var(--color-gray-500);
}

.chip {
  padding: 0.0625rem 0.4rem;
  border-radius: 6px;
  font-size: 0.75rem;
  font-weight: 600;
  background: var(--color-surface-muted);
  color: var(--color-gray-700);
}

.expense-amount {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--color-gray-900);
}

.row-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.25rem;
}

/* Vacío */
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
  margin: 0 0 0.5rem;
  font-size: 1.125rem;
  font-weight: 600;
  color: var(--color-gray-900);
}

.empty-text {
  max-width: 44ch;
  margin: 0;
  font-size: 0.875rem;
  color: var(--color-gray-500);
}

.row-enter-active,
.row-leave-active {
  transition: opacity 220ms ease-out, transform 220ms cubic-bezier(0.16, 1, 0.3, 1);
}

.row-enter-from,
.row-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}


@media (prefers-reduced-motion: reduce) {
  .row-enter-active,
  .row-leave-active {
    transition: none;
  }
}

@media (max-width: 640px) {
  /* En el móvil se toca la fila para editarla; borrar está dentro del editor */
  .row-actions {
    display: none;
  }

  .expense-row {
    padding-right: 0.75rem;
  }
}
.pending {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin-left: 0.375rem;
  font-weight: 600;
  color: var(--color-amber-ink);
}

.pending-icon {
  width: 0.875rem;
  height: 0.875rem;
}
</style>
