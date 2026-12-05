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

        <!-- Resumen -->
        <section class="panel overview" aria-live="polite" :aria-busy="showSkeleton">
          <div class="overview-top">
            <div>
              <p class="overview-label">{{ totalLabel }}</p>
              <p class="overview-total">
                <span v-if="showSkeleton" class="sk-line sk-total"></span>
                <template v-else>{{ formatMoney(total) }}</template>
              </p>
              <p v-if="!showSkeleton" class="overview-sub">
                {{ countLabel }}<template v-if="comparison"> · {{ comparison }}</template>
              </p>
            </div>
          </div>

          <!-- Presupuesto semanal: solo tiene sentido en la vista de semana -->
          <div v-if="mode === 'week' && budget !== null && !showSkeleton" class="budget-meter">
            <div class="meter-head">
              <span>Presupuesto {{ formatMoney(budget) }}</span>
              <span class="meter-percent">{{ budgetPercent }} %</span>
            </div>
            <div
              class="meter"
              role="meter"
              :aria-valuenow="Math.min(budgetPercent, 100)"
              aria-valuemin="0"
              aria-valuemax="100"
              :aria-label="`Gastado ${budgetPercent} % del presupuesto`"
            >
              <span class="meter-fill" :class="`is-${budgetState}`" :style="{ width: `${Math.min(budgetPercent, 100)}%` }"></span>
            </div>
            <p class="budget-status" :class="`is-${budgetState}`">
              <ExclamationTriangleIcon v-if="budgetState !== 'ok'" class="status-icon" aria-hidden="true" />
              <CheckCircleIcon v-else class="status-icon" aria-hidden="true" />
              {{ budgetMessage }}
            </p>
          </div>

          <!-- Por día -->
          <div v-if="!showSkeleton && total > 0" class="days">
            <p class="section-label">Por día</p>
            <div class="day-chart" :class="{ 'is-month': mode === 'month' }">
              <div
                v-for="day in dayBars"
                :key="day.key"
                class="day-col"
                :class="{ 'is-today': day.isToday, 'is-future': day.isFuture }"
                :title="`${day.title}: ${formatMoney(day.amount)}`"
              >
                <span class="day-track">
                  <span class="day-bar" :style="{ height: `${day.height}%` }"></span>
                </span>
                <span class="day-tick" aria-hidden="true">{{ day.tick }}</span>
              </div>
            </div>
            <ul class="visually-hidden">
              <li v-for="day in dayBars" :key="day.key">{{ day.title }}: {{ formatMoney(day.amount) }}</li>
            </ul>
          </div>
        </section>

        <!-- Por categoría -->
        <section v-if="!showSkeleton && total > 0" class="panel">
          <div class="panel-head">
            <h2 class="panel-title">Por categoría</h2>
            <button v-if="categoryFilter" type="button" class="link-btn" @click="categoryFilter = null">
              Ver todas
            </button>
          </div>
          <ul class="breakdown">
            <li v-for="item in breakdown" :key="item.category">
              <button
                type="button"
                class="breakdown-row"
                :class="{ 'is-selected': categoryFilter === item.category }"
                :aria-pressed="categoryFilter === item.category"
                @click="toggleFilter(item.category)"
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

        <!-- Lista -->
        <section class="sheet" :aria-busy="showSkeleton">
          <ul v-if="showSkeleton" class="skeleton" aria-label="Cargando gastos">
            <li v-for="n in 4" :key="n" class="skeleton-row">
              <span class="sk-tile"></span>
              <span class="sk-lines">
                <span class="sk-line" :style="{ width: `${30 + ((n * 13) % 30)}%` }"></span>
                <span class="sk-line sk-line--short"></span>
              </span>
            </li>
          </ul>

          <div v-else-if="visible.length === 0" class="empty">
            <BanknotesIcon class="empty-icon" aria-hidden="true" />
            <template v-if="categoryFilter">
              <p class="empty-title">Nada en {{ meta[categoryFilter].name }} en este periodo</p>
              <button type="button" class="btn-ghost" @click="categoryFilter = null">Ver todas las categorías</button>
            </template>
            <template v-else>
              <p class="empty-title">{{ offset === 0 ? 'Aún no has apuntado gastos' : 'No apuntaste gastos en este periodo' }}</p>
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
                  :class="{ 'is-editing': editing?.id === expense.id }"
                >
                  <button
                    type="button"
                    class="expense-main"
                    :aria-label="`Editar ${expense.description || meta[expense.category].name}, ${formatMoney(expense.amount)}`"
                    @click="startEdit(expense)"
                  >
                    <span class="tile" :style="tileStyle(meta[expense.category].color)" aria-hidden="true">
                      <component :is="meta[expense.category].icon" class="tile-glyph" />
                    </span>
                    <span class="expense-body">
                      <span class="expense-name">{{ expense.description || meta[expense.category].name }}</span>
                      <span class="expense-meta">
                        {{ meta[expense.category].name }}
                        <span v-if="expense.source === 'telegram'" class="chip">Telegram</span>
                      </span>
                    </span>
                    <span class="expense-amount">{{ formatMoney(expense.amount) }}</span>
                  </button>
                  <span class="row-actions">
                    <template v-if="confirmingId === expense.id">
                      <button type="button" class="btn-danger btn-small" @click="confirmDelete(expense)">Eliminar</button>
                      <button type="button" class="btn-ghost btn-small" @click="confirmingId = null">No</button>
                    </template>
                    <template v-else>
                      <button
                        type="button"
                        class="icon-btn icon-btn--danger"
                        :aria-label="`Eliminar ${expense.description || meta[expense.category].name}`"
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
      </main>

      <aside class="side">
        <!-- Apuntar / editar -->
        <form ref="composerEl" class="panel composer" novalidate @submit.prevent="submitExpense">
          <div class="panel-head">
            <h2 class="panel-title">{{ editing ? 'Editar gasto' : 'Apuntar gasto' }}</h2>
            <button v-if="editing" type="button" class="icon-btn" aria-label="Cancelar la edición" @click="cancelEdit">
              <XMarkIcon class="icon-btn-glyph" aria-hidden="true" />
            </button>
          </div>

          <div class="field">
            <label for="expense-amount" class="field-label">Importe</label>
            <div class="money-input" :class="{ 'has-error': amountError }">
              <span class="money-symbol" aria-hidden="true">$</span>
              <input
                id="expense-amount"
                ref="amountInput"
                v-model="form.amount"
                type="text"
                inputmode="decimal"
                autocomplete="off"
                placeholder="0.00"
                :aria-invalid="!!amountError"
                aria-describedby="expense-amount-error"
                @input="amountError = ''"
              />
            </div>
            <p v-if="amountError" id="expense-amount-error" class="field-error">{{ amountError }}</p>
          </div>

          <div class="field">
            <label for="expense-description" class="field-label">En qué</label>
            <input
              id="expense-description"
              v-model="form.description"
              type="text"
              class="text-input"
              maxlength="80"
              placeholder="Almuerzo, taxi, copias…"
            />
          </div>

          <fieldset class="field">
            <legend class="field-label">Categoría</legend>
            <div class="category-options">
              <label v-for="category in EXPENSE_CATEGORIES" :key="category" class="category-option">
                <input v-model="form.category" type="radio" name="expense-category" :value="category" class="visually-hidden" />
                <component :is="meta[category].icon" class="option-glyph" aria-hidden="true" />
                {{ meta[category].name }}
              </label>
            </div>
          </fieldset>

          <div class="field">
            <label for="expense-date" class="field-label">Fecha</label>
            <input id="expense-date" v-model="form.day" type="date" class="text-input" :max="todayKey" required />
          </div>

          <div class="composer-actions">
            <template v-if="editing">
              <button
                v-if="confirmingId === editing.id"
                type="button"
                class="btn-danger"
                @click="confirmDelete(editing)"
              >
                ¿Eliminar?
              </button>
              <button
                v-else
                type="button"
                class="icon-btn icon-btn--danger composer-delete"
                aria-label="Eliminar este gasto"
                @click="confirmingId = editing.id"
              >
                <TrashIcon class="icon-btn-glyph" aria-hidden="true" />
              </button>
              <button type="button" class="btn-ghost" @click="cancelEdit">Cancelar</button>
            </template>
            <button type="submit" class="btn-primary" :disabled="saving">
              {{ saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Apuntar' }}
            </button>
          </div>
        </form>

        <!-- Presupuesto -->
        <form class="panel" novalidate @submit.prevent="saveBudget">
          <h2 class="panel-title">Presupuesto semanal</h2>
          <p class="panel-text">
            De lunes a domingo. El bot de Telegram te avisa al llegar al 80 % y el domingo por la noche te manda el resumen de la semana.
          </p>
          <div class="field">
            <label for="weekly-budget" class="visually-hidden">Presupuesto semanal</label>
            <div class="budget-row">
              <div class="money-input" :class="{ 'has-error': budgetError }">
                <span class="money-symbol" aria-hidden="true">$</span>
                <input
                  id="weekly-budget"
                  v-model="budgetInput"
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  placeholder="Sin presupuesto"
                  :aria-invalid="!!budgetError"
                  @input="budgetError = ''"
                />
              </div>
              <button type="submit" class="btn-primary" :disabled="savingBudget || !budgetChanged">Guardar</button>
            </div>
            <p v-if="budgetError" class="field-error">{{ budgetError }}</p>
          </div>
          <button v-if="budget !== null" type="button" class="link-btn" :disabled="savingBudget" @click="removeBudget">
            Quitar presupuesto
          </button>
        </form>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import {
  addDays,
  addMonths,
  addWeeks,
  differenceInCalendarDays,
  eachDayOfInterval,
  format,
  isSameDay,
  startOfMonth,
  startOfWeek
} from 'date-fns'
import { es } from 'date-fns/locale'
import {
  PlusIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  TrashIcon,
  XMarkIcon,
  BanknotesIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon
} from '@heroicons/vue/24/outline'
import NavBar from '../components/NavBar.vue'
import { useExpensesStore } from '../stores/expenses'
import { useAuthStore } from '../stores/auth'
import { useToast } from '../composables/useToast'
import { tileStyle } from '../utils/categoryColor'
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_META as meta,
  formatMoney,
  parseAmount,
  type Expense,
  type ExpenseCategory
} from '../utils/expenses'

type Mode = 'week' | 'month'

const PERIODS: { value: Mode; label: string }[] = [
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' }
]

const store = useExpensesStore()
const authStore = useAuthStore()
const { success, error: showError } = useToast()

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
const todayKey = computed(() => format(now.value, 'yyyy-MM-dd'))

// ── Periodo ────────────────────────────────────────────────────────────────

const periodStart = computed(() =>
  mode.value === 'week'
    ? addWeeks(startOfWeek(now.value, { weekStartsOn: 1 }), offset.value)
    : addMonths(startOfMonth(now.value), offset.value)
)
const periodEnd = computed(() =>
  mode.value === 'week' ? addDays(periodStart.value, 7) : startOfMonth(addMonths(periodStart.value, 1))
)
const previousStart = computed(() =>
  mode.value === 'week' ? addWeeks(periodStart.value, -1) : addMonths(periodStart.value, -1)
)

const periodLabel = computed(() => {
  const start = periodStart.value
  if (mode.value === 'month') return capitalize(format(start, "MMMM 'de' yyyy", { locale: es }))
  const last = addDays(start, 6)
  const sameMonth = start.getMonth() === last.getMonth()
  return sameMonth
    ? `${format(start, 'd')} – ${format(last, "d 'de' MMMM", { locale: es })}`
    : `${format(start, "d 'de' MMM", { locale: es })} – ${format(last, "d 'de' MMM", { locale: es })}`
})

function setMode(value: Mode) {
  if (mode.value === value) return
  mode.value = value
  offset.value = 0
}

async function load() {
  // Se carga también el periodo anterior para compararlos
  await store.fetchRange(previousStart.value, periodEnd.value)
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

onMounted(() => {
  if (authStore.user) load()
})

// ── Datos del periodo ──────────────────────────────────────────────────────

const showSkeleton = computed(() => !loaded.value && store.loading)

const inPeriod = computed(() => {
  const from = periodStart.value.toISOString()
  const to = periodEnd.value.toISOString()
  return store.expenses.filter(e => e.spent_at >= from && e.spent_at < to)
})

const total = computed(() => sum(inPeriod.value))

const totalLabel = computed(() => {
  if (offset.value === 0) return mode.value === 'week' ? 'Esta semana' : 'Este mes'
  return mode.value === 'week' ? 'Esa semana' : 'Ese mes'
})

const countLabel = computed(() => {
  const n = inPeriod.value.length
  return n === 1 ? '1 gasto' : `${n} gastos`
})

// En el periodo en curso se compara con el anterior hasta el mismo punto
const comparison = computed(() => {
  const from = previousStart.value
  const cut = offset.value === 0
    ? new Date(from.getTime() + (now.value.getTime() - periodStart.value.getTime()))
    : periodStart.value
  const previous = sum(store.expenses.filter(e => e.spent_at >= from.toISOString() && e.spent_at < cut.toISOString()))
  const unit = mode.value === 'week' ? 'la semana pasada' : 'el mes pasado'
  const when = offset.value === 0 ? ' a estas alturas' : ''
  if (previous === 0) return ''
  const diff = total.value - previous
  if (Math.abs(diff) < 0.005) return `lo mismo que ${unit}${when}`
  return `${formatMoney(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que ${unit}${when}`
})

const budget = computed(() => store.weeklyBudget)
const budgetPercent = computed(() => (budget.value ? Math.round((total.value / budget.value) * 100) : 0))
const budgetState = computed<'ok' | 'warn' | 'over'>(() => {
  if (budget.value === null) return 'ok'
  if (total.value > budget.value) return 'over'
  return budgetPercent.value >= 80 ? 'warn' : 'ok'
})
const budgetMessage = computed(() => {
  if (budget.value === null) return ''
  const rest = budget.value - total.value
  if (budgetState.value === 'over') return `Te pasaste por ${formatMoney(-rest)}`
  if (offset.value !== 0) return `Sobraron ${formatMoney(rest)}`
  return budgetState.value === 'warn'
    ? `Te quedan ${formatMoney(rest)} para el resto de la semana`
    : `Te quedan ${formatMoney(rest)}`
})

const dayBars = computed(() => {
  const days = eachDayOfInterval({ start: periodStart.value, end: addDays(periodEnd.value, -1) })
  const totals = new Map<string, number>()
  for (const e of inPeriod.value) {
    const key = format(new Date(e.spent_at), 'yyyy-MM-dd')
    totals.set(key, (totals.get(key) ?? 0) + e.amount)
  }
  const max = Math.max(...totals.values(), 0)
  return days.map(day => {
    const key = format(day, 'yyyy-MM-dd')
    const amount = totals.get(key) ?? 0
    const dayOfMonth = day.getDate()
    return {
      key,
      amount,
      height: max > 0 && amount > 0 ? Math.max(4, (amount / max) * 100) : 0,
      isToday: isSameDay(day, now.value),
      isFuture: day > now.value,
      title: capitalize(format(day, "EEEE d 'de' MMMM", { locale: es })),
      tick: mode.value === 'week'
        ? capitalize(format(day, 'EEEEEE', { locale: es }))
        : dayOfMonth === 1 || dayOfMonth % 5 === 0 ? String(dayOfMonth) : ''
    }
  })
})

const breakdown = computed(() => {
  const totals = new Map<ExpenseCategory, number>()
  for (const e of inPeriod.value) totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount)
  const max = Math.max(...totals.values(), 0)
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([category, amount]) => ({
      category,
      amount,
      percent: total.value ? Math.round((amount / total.value) * 100) : 0,
      share: max ? (amount / max) * 100 : 0
    }))
})

function toggleFilter(category: ExpenseCategory) {
  categoryFilter.value = categoryFilter.value === category ? null : category
}

const visible = computed(() =>
  categoryFilter.value ? inPeriod.value.filter(e => e.category === categoryFilter.value) : inPeriod.value
)

const groups = computed(() => {
  const map = new Map<string, Expense[]>()
  for (const e of visible.value) {
    const key = format(new Date(e.spent_at), 'yyyy-MM-dd')
    map.set(key, [...(map.get(key) ?? []), e])
  }
  return [...map.entries()].map(([day, items]) => ({ day, items, total: sum(items), label: dayLabel(day) }))
})

function dayLabel(key: string) {
  const date = new Date(`${key}T12:00:00`)
  const diff = differenceInCalendarDays(now.value, date)
  if (diff === 0) return 'Hoy'
  if (diff === 1) return 'Ayer'
  return capitalize(format(date, "EEEE d 'de' MMMM", { locale: es }))
}

// ── Apuntar y editar ───────────────────────────────────────────────────────

interface ExpenseForm {
  amount: string
  description: string
  category: ExpenseCategory
  day: string
}

const form = ref<ExpenseForm>(blankForm())
const editing = ref<Expense | null>(null)
const saving = ref(false)
const amountError = ref('')
const composerEl = ref<HTMLFormElement | null>(null)
const amountInput = ref<HTMLInputElement | null>(null)

function blankForm(): ExpenseForm {
  return { amount: '', description: '', category: 'comida', day: format(new Date(), 'yyyy-MM-dd') }
}

function goToComposer() {
  composerEl.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  amountInput.value?.focus({ preventScroll: true })
}

async function startEdit(expense: Expense) {
  confirmingId.value = null
  editing.value = expense
  form.value = {
    amount: expense.amount.toFixed(2),
    description: expense.description ?? '',
    category: expense.category,
    day: format(new Date(expense.spent_at), 'yyyy-MM-dd')
  }
  amountError.value = ''
  await nextTick()
  goToComposer()
}

function cancelEdit() {
  confirmingId.value = null
  editing.value = null
  form.value = blankForm()
  amountError.value = ''
}

// Hoy guarda la hora real; otro día, el mediodía de ese día. Al editar sin cambiar el día se conserva la hora.
function spentAtFor(day: string): string {
  if (editing.value && format(new Date(editing.value.spent_at), 'yyyy-MM-dd') === day) return editing.value.spent_at
  if (day === todayKey.value) return new Date().toISOString()
  return new Date(`${day}T12:00:00`).toISOString()
}

async function submitExpense() {
  const amount = parseAmount(form.value.amount)
  if (amount === null) {
    amountError.value = 'Escribe un importe mayor que 0, por ejemplo 4.50'
    amountInput.value?.focus()
    return
  }
  const day = form.value.day && form.value.day <= todayKey.value ? form.value.day : todayKey.value
  const input = {
    amount,
    category: form.value.category,
    description: form.value.description.trim() || null,
    spent_at: spentAtFor(day)
  }

  saving.value = true
  const result = editing.value
    ? await store.updateExpense(editing.value.id, input)
    : await store.createExpense(input)
  saving.value = false

  if (result.error) {
    showError('No se pudo guardar el gasto. Inténtalo de nuevo.')
    return
  }
  success(editing.value ? 'Gasto actualizado' : `Apuntado: ${formatMoney(amount)}`)
  const keepCategory = form.value.category
  cancelEdit()
  form.value.category = keepCategory
}

async function confirmDelete(expense: Expense) {
  confirmingId.value = null
  const { error } = await store.deleteExpense(expense.id)
  if (error) {
    showError('No se pudo eliminar el gasto.')
    return
  }
  if (editing.value?.id === expense.id) cancelEdit()
  success('Gasto eliminado')
}

// ── Presupuesto ────────────────────────────────────────────────────────────

const budgetInput = ref('')
const budgetError = ref('')
const savingBudget = ref(false)

watch(budget, value => {
  budgetInput.value = value === null ? '' : value.toFixed(2)
}, { immediate: true })

const budgetChanged = computed(() => {
  const parsed = budgetInput.value.trim() ? parseAmount(budgetInput.value) : null
  return budgetInput.value.trim() !== '' && parsed !== budget.value
})

async function saveBudget() {
  const amount = parseAmount(budgetInput.value)
  if (amount === null) {
    budgetError.value = 'Escribe un importe mayor que 0'
    return
  }
  savingBudget.value = true
  const { error } = await store.setWeeklyBudget(amount)
  savingBudget.value = false
  if (error) {
    showError('No se pudo guardar el presupuesto.')
    return
  }
  success(`Presupuesto semanal: ${formatMoney(amount)}`)
}

async function removeBudget() {
  savingBudget.value = true
  const { error } = await store.setWeeklyBudget(null)
  savingBudget.value = false
  if (error) {
    showError('No se pudo quitar el presupuesto.')
    return
  }
  success('Presupuesto quitado')
}

// ── Utilidades ─────────────────────────────────────────────────────────────

function sum(items: Expense[]) {
  return items.reduce((acc, e) => acc + e.amount, 0)
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
</script>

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

/* Botones */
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
  cursor: pointer;
  transition: background-color var(--transition-fast), border-color var(--transition-fast), color var(--transition-fast);
}

.btn-primary {
  border: 1px solid var(--color-primary-strong);
  background: var(--color-primary-strong);
  color: #ffffff;
}

.btn-primary:hover:not(:disabled) {
  border-color: var(--color-primary-ink);
  background: var(--color-primary-ink);
}

.btn-primary:disabled,
.btn-danger:disabled {
  opacity: 0.6;
  cursor: not-allowed;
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
  background: var(--color-error-ink);
}

.btn-small {
  min-height: 2rem;
  padding: 0 0.625rem;
  font-size: 0.8125rem;
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--color-gray-500);
  cursor: pointer;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}

.icon-btn:hover:not(:disabled) {
  background: var(--color-surface-muted);
  color: var(--color-gray-900);
}

.icon-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.icon-btn--danger:hover:not(:disabled) {
  background: var(--color-error-wash);
  color: var(--color-error-ink);
}

.icon-btn-glyph {
  width: 1.25rem;
  height: 1.25rem;
}

.link-btn {
  align-self: flex-start;
  padding: 0;
  border: none;
  background: none;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-primary-ink);
  cursor: pointer;
}

.link-btn:hover:not(:disabled) {
  text-decoration: underline;
  text-underline-offset: 0.2em;
}

button:focus-visible,
.category-option:has(input:focus-visible) {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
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
  background: #ffffff;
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

/* Paneles */
.panel {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.5rem;
  background: #ffffff;
  border: 1px solid var(--color-line);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(26, 28, 29, 0.08);
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.panel-title {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 600;
}

.panel-text {
  margin: -0.5rem 0 0;
  font-size: 0.875rem;
  color: var(--color-gray-500);
}

.section-label {
  margin: 0 0 0.75rem;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-gray-500);
}

/* Resumen */
.overview {
  gap: 1.5rem;
}

.overview-label {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-gray-500);
}

.overview-total {
  margin: 0.25rem 0;
  font-size: 2.5rem;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: var(--color-gray-900);
}

.overview-sub {
  margin: 0;
  font-size: 0.875rem;
  color: var(--color-gray-600);
}

.budget-meter {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.meter-head {
  display: flex;
  justify-content: space-between;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-gray-700);
  font-variant-numeric: tabular-nums;
}

.meter {
  height: 0.625rem;
  overflow: hidden;
  border-radius: 9999px;
  background: var(--color-surface-muted);
}

.meter-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--color-success);
  transition: width 400ms cubic-bezier(0.16, 1, 0.3, 1);
}

.meter-fill.is-warn {
  background: var(--color-amber);
}

.meter-fill.is-over {
  background: var(--color-error-deep);
}

.budget-status {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 0.375rem;
  margin: 0;
  padding: 0.25rem 0.625rem;
  border-radius: 9999px;
  font-size: 0.8125rem;
  font-weight: 600;
  background: var(--color-success-wash);
  color: var(--color-success-ink);
}

.budget-status.is-warn {
  background: var(--color-amber-wash);
  color: var(--color-amber-ink);
}

.budget-status.is-over {
  background: var(--color-error-wash);
  color: var(--color-error-ink);
}

.status-icon {
  width: 1rem;
  height: 1rem;
}

/* Por día */
.day-chart {
  display: grid;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-flow: column;
  gap: 0.5rem;
  height: 8rem;
}

.day-chart.is-month {
  gap: 2px;
}

.day-col {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  min-width: 0;
}

.day-track {
  display: flex;
  flex: 1;
  align-items: flex-end;
  border-bottom: 1px solid var(--color-line);
}

.day-bar {
  display: block;
  width: 100%;
  border-radius: 4px 4px 0 0;
  background: var(--color-primary-tint);
  transition: height 400ms cubic-bezier(0.16, 1, 0.3, 1);
}

.is-month .day-bar {
  border-radius: 2px 2px 0 0;
}

.day-col.is-today .day-bar {
  background: var(--color-primary);
}

.day-tick {
  height: 1rem;
  font-size: 0.75rem;
  font-weight: 500;
  text-align: center;
  color: var(--color-gray-500);
  font-variant-numeric: tabular-nums;
}

.day-col.is-today .day-tick {
  font-weight: 700;
  color: var(--color-primary-ink);
}

.day-col.is-future .day-tick {
  color: var(--color-gray-400);
}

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

.tile {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 10px;
}

.tile-glyph {
  width: 1.25rem;
  height: 1.25rem;
}

/* Lista */
.sheet {
  overflow: clip;
  background: #ffffff;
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

.composer-delete {
  width: 2.5rem;
  height: 2.5rem;
  margin-right: auto;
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

/* Formulario */
.field {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: none;
}

.field-label {
  padding: 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-gray-700);
}

.text-input,
.money-input {
  min-height: 2.5rem;
  border: 1px solid var(--color-gray-300);
  border-radius: 8px;
  background: #ffffff;
  font-size: 1rem;
  color: var(--color-gray-900);
}

.text-input {
  width: 100%;
  padding: 0 0.75rem;
  font-family: inherit;
}

.text-input::placeholder,
.money-input input::placeholder {
  color: var(--color-gray-500);
}

.text-input:focus,
.money-input:focus-within {
  border-color: var(--color-primary-tint);
  outline: none;
  box-shadow: 0 0 0 3px var(--color-primary-wash);
}

.money-input {
  display: flex;
  flex: 1;
  align-items: center;
  min-width: 0;
  padding-left: 0.75rem;
}

.money-input.has-error {
  border-color: var(--color-error-deep);
}

.money-symbol {
  font-weight: 600;
  color: var(--color-gray-500);
}

.money-input input {
  flex: 1;
  min-width: 0;
  height: 2.375rem;
  padding: 0 0.75rem 0 0.25rem;
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: 1rem;
  font-variant-numeric: tabular-nums;
  color: inherit;
  outline: none;
}

#expense-amount {
  font-size: 1.25rem;
  font-weight: 700;
}

.field-error {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--color-error-ink);
}

.category-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.375rem;
}

.category-option {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.5rem;
  padding: 0 0.625rem;
  border: 1px solid var(--color-line);
  border-radius: 8px;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--color-gray-700);
  cursor: pointer;
  transition: background-color var(--transition-fast), border-color var(--transition-fast), color var(--transition-fast);
}

.category-option:hover {
  background: var(--color-surface-muted);
}

.category-option:has(input:checked) {
  border-color: var(--color-primary-tint);
  background: var(--color-primary-wash);
  font-weight: 600;
  color: var(--color-primary-ink);
}

.option-glyph {
  flex-shrink: 0;
  width: 1.125rem;
  height: 1.125rem;
}

.composer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

.composer-actions .btn-primary {
  flex: 1;
}

.composer {
  scroll-margin-top: 5rem;
}

.budget-row {
  display: flex;
  gap: 0.5rem;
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
  display: block;
  background: linear-gradient(90deg, var(--color-surface-muted) 0%, var(--color-gray-50) 50%, var(--color-surface-muted) 100%);
  background-size: 200% 100%;
  animation: shimmer 1.4s ease-in-out infinite;
}

.sk-tile {
  flex-shrink: 0;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 10px;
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

.sk-total {
  width: 8rem;
  height: 2.5rem;
}

@keyframes shimmer {
  from { background-position: 100% 0; }
  to { background-position: -100% 0; }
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

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

@media (prefers-reduced-motion: reduce) {
  .sk-tile,
  .sk-line {
    animation: none;
  }

  .meter-fill,
  .bar-fill,
  .day-bar,
  .row-enter-active,
  .row-leave-active {
    transition: none;
  }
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

  .panel {
    padding: 1.25rem;
  }

  .overview-total {
    font-size: 2rem;
  }

  /* En el móvil se toca la fila para editarla; borrar está dentro del editor */
  .row-actions {
    display: none;
  }

  .expense-row {
    padding-right: 0.75rem;
  }
}
</style>
