<template>
  <section class="panel overview" aria-live="polite" :aria-busy="loading">
    <div class="overview-top">
      <div>
        <p class="overview-label">{{ totalLabel }}</p>
        <p class="overview-total">
          <span v-if="loading" class="sk-line sk-total"></span>
          <template v-else>{{ formatMoney(total) }}</template>
        </p>
        <p v-if="!loading" class="overview-sub">
          {{ countLabel }}<template v-if="comparison"> · {{ comparison }}</template>
        </p>
      </div>
    </div>

    <!-- Presupuesto semanal: solo tiene sentido en la vista de semana -->
    <div v-if="mode === 'week' && budget !== null && !loading" class="budget-meter">
      <div class="meter-head">
        <span>Presupuesto {{ formatMoney(budget) }}</span>
        <span class="meter-percent">{{ budgetInfo.percent }} %</span>
      </div>
      <div
        class="meter"
        role="meter"
        :aria-valuenow="Math.min(budgetInfo.percent, 100)"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-label="`Gastado ${budgetInfo.percent} % del presupuesto`"
      >
        <span
          class="meter-fill"
          :class="`is-${budgetInfo.state}`"
          :style="{ width: `${Math.min(budgetInfo.percent, 100)}%` }"
        ></span>
      </div>
      <p class="budget-status" :class="`is-${budgetInfo.state}`">
        <ExclamationTriangleIcon v-if="budgetInfo.state !== 'ok'" class="status-icon" aria-hidden="true" />
        <CheckCircleIcon v-else class="status-icon" aria-hidden="true" />
        {{ budgetInfo.message }}
      </p>
    </div>

    <!-- Por día -->
    <div v-if="!loading && total > 0" class="days">
      <p class="section-label">Por día</p>
      <div class="day-chart" :class="{ 'is-month': mode === 'month' }">
        <div
          v-for="day in days"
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
        <li v-for="day in days" :key="day.key">{{ day.title }}: {{ formatMoney(day.amount) }}</li>
      </ul>
    </div>
  </section>
</template>

<script setup lang="ts">
import { CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/vue/24/outline'
import { formatMoney } from '@/utils/expenses'
import type { BudgetStatus, DayBar, PeriodMode } from '@/utils/expenseStats'

/** Total del periodo, presupuesto semanal y barras por día. */
defineProps<{
  loading: boolean
  mode: PeriodMode
  total: number
  totalLabel: string
  countLabel: string
  comparison: string
  budget: number | null
  budgetInfo: BudgetStatus
  days: DayBar[]
}>()
</script>

<style scoped src="./expenses-ui.css"></style>

<style scoped>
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


@media (prefers-reduced-motion: reduce) {
  .meter-fill,
  .day-bar {
    transition: none;
  }
}

@media (max-width: 640px) {
  .overview-total {
    font-size: 2rem;
  }
}
</style>
