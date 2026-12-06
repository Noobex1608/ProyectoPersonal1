<template>
  <section class="week" aria-labelledby="week-title">
    <header class="week-head">
      <div>
        <h2 id="week-title">Tu semana</h2>
        <p class="week-range">{{ rangeLabel }}</p>
      </div>
      <p class="week-headline" :class="{ 'is-loading': loading }" aria-live="polite">
        {{ loading ? 'Preparando tu resumen…' : summary.headline }}
      </p>
    </header>

    <div class="week-grid">
      <!-- Tareas -->
      <div class="week-block">
        <div class="block-head">
          <h3>Tareas</h3>
          <RouterLink to="/todos" class="block-link">Ver tareas</RouterLink>
        </div>
        <dl class="figures">
          <div class="figure">
            <dt>Hechas</dt>
            <dd>{{ summary.tasks.done }}</dd>
          </div>
          <div class="figure">
            <dt>Quedan esta semana</dt>
            <dd>{{ summary.tasks.dueRest }}</dd>
          </div>
          <div class="figure" :class="{ 'is-alert': summary.tasks.overdue > 0 }">
            <dt>Atrasadas</dt>
            <dd>{{ summary.tasks.overdue }}</dd>
          </div>
        </dl>
        <p class="block-note">
          {{ upcomingLabel }}
        </p>
      </div>

      <!-- Gastos -->
      <div class="week-block">
        <div class="block-head">
          <h3>Gastos</h3>
          <RouterLink to="/expenses" class="block-link">Ver gastos</RouterLink>
        </div>
        <p class="spent">
          <span class="spent-amount">{{ formatMoney(summary.money.spent) }}</span>
          <span v-if="summary.money.budget !== null" class="spent-of">de {{ formatMoney(summary.money.budget) }}</span>
        </p>
        <div
          v-if="summary.money.budget !== null"
          class="meter"
          role="meter"
          :aria-valuenow="Math.min(summary.money.status.percent, 100)"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-label="`Gastado ${summary.money.status.percent} % del presupuesto semanal`"
        >
          <span
            class="meter-fill"
            :class="`is-${summary.money.status.state}`"
            :style="{ width: `${Math.min(summary.money.status.percent, 100)}%` }"
          ></span>
        </div>
        <p class="block-note">
          {{ moneyNote }}
          <RouterLink v-if="summary.money.budget === null" to="/expenses" class="inline-link">
            Pon un presupuesto semanal
          </RouterLink>
        </p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { EXPENSE_CATEGORY_META as meta, formatMoney } from '@/utils/expenses'
import { capitalize } from '@/utils/expenseStats'
import { weekLastDay, type WeeklySummary } from '@/utils/weeklySummary'

/** Resumen de la semana en curso: productividad y presupuesto juntos. */
const props = defineProps<{
  summary: WeeklySummary
  loading: boolean
}>()

const rangeLabel = computed(() => {
  const start = props.summary.period.start
  const last = weekLastDay(props.summary.period)
  // «lunes 30 de noviembre – domingo 6 de diciembre» si la semana cruza de mes
  const startFormat = start.getMonth() === last.getMonth() ? 'EEEE d' : "EEEE d 'de' MMMM"
  return `${format(start, startFormat, { locale: es })} – ${format(last, "EEEE d 'de' MMMM", { locale: es })}`
})

const moneyNote = computed(() => {
  const { money } = props.summary
  const parts: string[] = []
  if (money.budget !== null) parts.push(`${money.status.message}.`)
  if (money.comparison) parts.push(`${capitalize(money.comparison)}.`)
  else if (money.count === 0) parts.push('Aún no has apuntado gastos esta semana.')
  if (money.topCategory) {
    parts.push(`Lo que más: ${meta[money.topCategory.category].name.toLowerCase()} (${formatMoney(money.topCategory.amount)}).`)
  }
  return parts.join(' ')
})

const upcomingLabel = computed(() => {
  const n = props.summary.tasks.upcoming
  if (n === 0) return 'Nada vence en los próximos 7 días.'
  return `${n} ${n === 1 ? 'entrega' : 'entregas'} en los próximos 7 días.`
})
</script>

<style scoped>
.week {
  margin-bottom: 2rem;
  padding: 1.5rem;
  background: var(--color-surface);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.week-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.75rem 2rem;
  padding-bottom: 1.25rem;
  margin-bottom: 1.25rem;
  border-bottom: 1px solid var(--color-line);
}

.week-head h2 {
  margin: 0;
  font-size: 1.5rem;
  color: var(--color-gray-900);
}

.week-range {
  margin: 0.125rem 0 0;
  font-size: 0.875rem;
  color: var(--color-gray-500);
}

.week-range::first-letter {
  text-transform: uppercase;
}

.week-headline {
  flex: 1 1 22rem;
  max-width: 40rem;
  margin: 0;
  font-size: 1.0625rem;
  font-weight: 600;
  line-height: 1.45;
  color: var(--color-gray-800);
  text-align: right;
}

.week-headline.is-loading {
  font-weight: 400;
  color: var(--color-gray-500);
}

.week-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2rem;
}

.week-block + .week-block {
  padding-left: 2rem;
  border-left: 1px solid var(--color-line);
}

.block-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 0.75rem;
}

.block-head h3 {
  margin: 0;
  font-size: 0.8125rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-gray-500);
}

.block-link,
.inline-link {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-primary-ink);
  text-decoration: none;
}

.block-link:hover,
.inline-link:hover {
  text-decoration: underline;
}

.figures {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1rem;
  margin: 0;
}

/* Si una etiqueta ocupa dos líneas, las cifras siguen alineadas abajo */
.figure {
  display: flex;
  flex-direction: column;
}

.figure dt {
  flex: 1;
  font-size: 0.8125rem;
  color: var(--color-gray-500);
}

.figure dd {
  margin: 0.125rem 0 0;
  font-size: 2rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
  color: var(--color-gray-900);
}

.figure.is-alert dd {
  color: var(--color-error-deep);
}

.spent {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  margin: 0;
}

.spent-amount {
  font-size: 2rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
  color: var(--color-gray-900);
}

.spent-of {
  font-size: 0.9375rem;
  color: var(--color-gray-500);
}

.meter {
  height: 8px;
  margin-top: 0.75rem;
  border-radius: 9999px;
  background: var(--color-surface-muted);
  overflow: hidden;
}

.meter-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--color-success-strong);
  transition: width 400ms cubic-bezier(0.16, 1, 0.3, 1);
}

.meter-fill.is-warn {
  background: var(--color-amber);
}

.meter-fill.is-over {
  background: var(--color-error-deep);
}

.block-note {
  margin: 0.875rem 0 0;
  font-size: 0.875rem;
  line-height: 1.5;
  color: var(--color-gray-600);
}

@media (max-width: 768px) {
  .week {
    padding: 1.25rem;
  }

  .week-headline {
    text-align: left;
  }

  .week-grid {
    grid-template-columns: 1fr;
    gap: 1.5rem;
  }

  .week-block + .week-block {
    padding-left: 0;
    padding-top: 1.5rem;
    border-left: none;
    border-top: 1px solid var(--color-line);
  }
}

@media (prefers-reduced-motion: reduce) {
  .meter-fill {
    transition: none;
  }
}
</style>
