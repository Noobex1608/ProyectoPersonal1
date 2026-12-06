<template>
  <div class="expenses-view">
    <NavBar />

    <div class="layout">
      <main class="main">
        <header class="page-header">
          <div class="page-heading">
            <h1>Gastos</h1>
            <p class="page-summary">Lo que apuntas aquí o en el bot de Telegram</p>
          </div>
          <button v-if="isNarrow" type="button" class="btn-primary" @click="goToComposer">
            <PlusIcon class="btn-icon" aria-hidden="true" />
            Apuntar gasto
          </button>
        </header>

        <!-- Periodo -->
        <div class="period-bar">
          <div class="segmented" role="group" aria-label="Periodo">
            <button
              v-for="option in PERIODS"
              :key="option.value"
              type="button"
              class="segment"
              :class="{ 'is-active': mode === option.value }"
              :aria-pressed="mode === option.value"
              @click="setMode(option.value)"
            >
              {{ option.label }}
            </button>
          </div>
          <div class="period-nav">
            <button type="button" class="icon-btn" :aria-label="mode === 'week' ? 'Semana anterior' : 'Mes anterior'" @click="offset--">
              <ChevronLeftIcon class="icon-btn-glyph" aria-hidden="true" />
            </button>
            <span class="period-label">{{ periodLabel }}</span>
            <button
              type="button"
              class="icon-btn"
              :aria-label="mode === 'week' ? 'Semana siguiente' : 'Mes siguiente'"
              :disabled="offset >= 0"
              @click="offset++"
            >
              <ChevronRightIcon class="icon-btn-glyph" aria-hidden="true" />
            </button>
          </div>
        </div>

        <ExpenseOverview
          :loading="showSkeleton"
          :mode="mode"
          :total="total"
          :total-label="totalLabel"
          :count-label="countLabel"
          :comparison="comparison"
          :budget="budget"
          :budget-info="budgetInfo"
          :days="dayBars"
        />

        <CategoryBreakdown
          v-if="!showSkeleton && total > 0"
          :items="breakdown"
          :filter="categoryFilter"
          @toggle="toggleFilter"
          @clear="categoryFilter = null"
        />

        <ExpenseList
          v-model:confirming-id="confirmingId"
          :loading="showSkeleton"
          :groups="groups"
          :filter="categoryFilter"
          :is-current-period="offset === 0"
          :editing-id="editing?.id ?? null"
          @edit="startEdit"
          @delete="confirmDelete"
          @clear-filter="categoryFilter = null"
        />
      </main>

      <aside class="side">
        <ExpenseComposer
          ref="composer"
          v-model:confirming-id="confirmingId"
          :editing="editing"
          @close="finishEdit"
          @delete="confirmDelete"
        />
        <BudgetForm />
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { OFFLINE_QUEUED_MESSAGE } from '@/utils/networkError'
import {
  PlusIcon,
  ChevronLeftIcon,
  ChevronRightIcon
} from '@heroicons/vue/24/outline'
import NavBar from '../components/NavBar.vue'
import ExpenseOverview from '../components/expenses/ExpenseOverview.vue'
import CategoryBreakdown from '../components/expenses/CategoryBreakdown.vue'
import ExpenseList from '../components/expenses/ExpenseList.vue'
import ExpenseComposer from '../components/expenses/ExpenseComposer.vue'
import BudgetForm from '../components/expenses/BudgetForm.vue'
import { useExpensesStore } from '../stores/expenses'
import { useAuthStore } from '../stores/auth'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '../composables/useToast'
import type { Expense, ExpenseCategory } from '../utils/expenses'
import {
  budgetStatus,
  categoryBreakdown,
  comparisonLabel,
  dayBars as buildDayBars,
  expensesBetween,
  getPeriod,
  groupByDay,
  periodLabel as buildPeriodLabel,
  sumExpenses,
  type PeriodMode as Mode
} from '../utils/expenseStats'

const PERIODS: { value: Mode; label: string }[] = [
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' }
]

const store = useExpensesStore()
const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()
const { success, info, error: showError } = useToast()

const mode = ref<Mode>('week')
const offset = ref(0)
const loaded = ref(false)
const categoryFilter = ref<ExpenseCategory | null>(null)
const confirmingId = ref<string | null>(null)

// Por debajo de 1024px el formulario queda debajo de la lista: un botón lleva hasta él
const narrowQuery = window.matchMedia('(max-width: 1024px)')
const isNarrow = ref(narrowQuery.matches)
narrowQuery.addEventListener('change', e => (isNarrow.value = e.matches))

const now = ref(new Date())

// ── Periodo ────────────────────────────────────────────────────────────────

const period = computed(() => getPeriod(mode.value, offset.value, now.value))
const periodLabel = computed(() => buildPeriodLabel(mode.value, period.value.start))

function setMode(value: Mode) {
  if (mode.value === value) return
  mode.value = value
  offset.value = 0
}

async function load() {
  // Se carga también el periodo anterior para compararlos
  await store.fetchRange(period.value.previousStart, period.value.end)
  loaded.value = true
}

watch([mode, offset], () => {
  categoryFilter.value = null
  confirmingId.value = null
  load()
})

watch(() => authStore.user?.id, id => {
  if (id) load()
})

onMounted(async () => {
  const fromShortcut = 'new' in route.query
  if (fromShortcut) {
    // Acceso directo «Apuntar gasto» del icono: directo al formulario
    router.replace({ query: { ...route.query, new: undefined } })
    await nextTick()
    goToComposer()
  }
  if (authStore.user) {
    await load()
    // La lista recién cargada empuja el formulario hacia abajo: se vuelve a él
    if (fromShortcut) goToComposer()
  }
})

// ── Datos del periodo ──────────────────────────────────────────────────────

const showSkeleton = computed(() => !loaded.value && store.loading)

const inPeriod = computed(() => expensesBetween(store.expenses, period.value.start, period.value.end))

const total = computed(() => sumExpenses(inPeriod.value))

const totalLabel = computed(() => {
  if (offset.value === 0) return mode.value === 'week' ? 'Esta semana' : 'Este mes'
  return mode.value === 'week' ? 'Esa semana' : 'Ese mes'
})

const countLabel = computed(() => {
  const n = inPeriod.value.length
  return n === 1 ? '1 gasto' : `${n} gastos`
})

// En el periodo en curso se compara con el anterior hasta el mismo punto
const comparison = computed(() =>
  comparisonLabel({
    expenses: store.expenses,
    mode: mode.value,
    offset: offset.value,
    period: period.value,
    total: total.value,
    now: now.value
  })
)

const budget = computed(() => store.weeklyBudget)
const budgetInfo = computed(() => budgetStatus(total.value, budget.value, offset.value))

const dayBars = computed(() => buildDayBars(inPeriod.value, period.value, mode.value, now.value))
const breakdown = computed(() => categoryBreakdown(inPeriod.value))

function toggleFilter(category: ExpenseCategory) {
  categoryFilter.value = categoryFilter.value === category ? null : category
}

const visible = computed(() =>
  categoryFilter.value ? inPeriod.value.filter(e => e.category === categoryFilter.value) : inPeriod.value
)

const groups = computed(() => groupByDay(visible.value, now.value))

// ── Apuntar y editar ───────────────────────────────────────────────────────

const editing = ref<Expense | null>(null)
const composer = ref<InstanceType<typeof ExpenseComposer> | null>(null)

function goToComposer() {
  composer.value?.focus()
}

async function startEdit(expense: Expense) {
  confirmingId.value = null
  editing.value = expense
  await nextTick()
  goToComposer()
}

// El formulario ya se vació solo (al guardar o cancelar)
function finishEdit() {
  confirmingId.value = null
  editing.value = null
}

async function confirmDelete(expense: Expense) {
  confirmingId.value = null
  const { error, queued } = await store.deleteExpense(expense.id)
  if (error) {
    showError('No se pudo eliminar el gasto.')
    return
  }
  if (editing.value?.id === expense.id) {
    composer.value?.reset()
    finishEdit()
  }
  if (queued) info(OFFLINE_QUEUED_MESSAGE)
  else success('Gasto eliminado')
}
</script>

<style scoped src="../components/expenses/expenses-ui.css"></style>

<style scoped>
.expenses-view {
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

.main {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-width: 0;
}

.side {
  position: sticky;
  top: 5.5rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  align-self: start;
}

/* Cabecera */
.page-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 0.5rem;
}

.page-heading h1 {
  margin: 0;
  font-size: 2rem;
}

.page-summary {
  margin: 0.25rem 0 0;
  font-size: 0.875rem;
  color: var(--color-gray-500);
}

/* Periodo */
.period-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.segmented {
  display: inline-flex;
  padding: 0.25rem;
  border-radius: 8px;
  background: var(--color-surface-muted);
}

.segment {
  min-height: 2rem;
  padding: 0 1rem;
  border: none;
  border-radius: 6px;
  background: transparent;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-gray-500);
  cursor: pointer;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}

.segment:hover {
  color: var(--color-gray-900);
}

.segment.is-active {
  background: var(--color-surface);
  color: var(--color-primary-ink);
  box-shadow: 0 1px 3px rgba(26, 28, 29, 0.12);
}

.period-nav {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.period-label {
  min-width: 11rem;
  font-size: 0.9375rem;
  font-weight: 600;
  text-align: center;
  color: var(--color-gray-900);
}

@media (max-width: 1024px) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .side {
    position: static;
  }
}

@media (max-width: 640px) {
  .layout {
    padding: 1rem;
  }

  .page-heading h1 {
    font-size: 1.75rem;
  }

  .period-bar {
    flex-direction: column;
    align-items: stretch;
  }

  .segmented {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .period-nav {
    justify-content: space-between;
  }
}
</style>
