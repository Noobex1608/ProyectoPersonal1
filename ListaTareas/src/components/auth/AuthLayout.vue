<template>
  <div class="auth">
    <header class="auth-intro">
      <p class="brand">
        <BrandMark class="brand-icon" />
        Apunta
      </p>
      <div class="today">
        <p class="today-weekday">{{ today.weekday }}</p>
        <p class="today-date">{{ today.date }}</p>
        <p class="today-pitch">
          Tus entregas ordenadas por fecha, un aviso por Telegram 72 horas antes y el modo estudio a un clic de
          cada tarea.
        </p>
      </div>
    </header>

    <main class="auth-panel">
      <div class="auth-form">
        <h1>{{ title }}</h1>
        <p v-if="lead" class="auth-lead">{{ lead }}</p>
        <div class="auth-body">
          <slot />
        </div>
        <div v-if="$slots.footer" class="auth-footer">
          <slot name="footer" />
        </div>
      </div>
    </main>

    <aside class="auth-week" aria-labelledby="week-note">
      <ol class="week">
        <li
          v-for="(day, i) in week"
          :key="day.key"
          class="day"
          :class="{ 'is-today': day.isToday }"
          :style="{ '--i': i }"
        >
          <span class="day-name">{{ day.isToday ? 'Hoy' : day.weekday }}</span>
          <span class="day-num">{{ day.day }}</span>
          <span v-if="day.task" class="task">
            {{ day.task.title }}
            <span v-if="day.task.chip" class="chip" :class="`chip-${day.task.chip.tone}`">{{ day.task.chip.label }}</span>
          </span>
        </li>
      </ol>
      <p id="week-note" class="week-note"><strong>Ejemplo.</strong> Así se ve una semana con tus entregas en Apunta.</p>
    </aside>
  </div>
</template>

<script setup lang="ts">
import BrandMark from '@/components/BrandMark.vue'
import { exampleWeek, todayParts } from '@/utils/authWeek'

/**
 * Marco de las pantallas de acceso: a la izquierda, hoy y una semana de
 * ejemplo; a la derecha (arriba en el móvil), el formulario de cada pantalla.
 */
defineProps<{ title: string; lead?: string }>()

const now = new Date()
const today = todayParts(now)
const week = exampleWeek(now)
</script>

<style scoped>
.auth {
  min-height: 100vh;
  min-height: 100dvh;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(24rem, 34rem);
  grid-template-rows: 1fr auto;
  grid-template-areas:
    'intro panel'
    'week panel';
  background: var(--color-gray-50);
}

/* Hoy */
.auth-intro {
  grid-area: intro;
  display: flex;
  flex-direction: column;
  padding: calc(3rem + var(--safe-top)) clamp(2rem, 5vw, 4.5rem) 0;
}

.brand {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--color-gray-900);
}

.brand-icon {
  width: 1.875rem;
  height: 1.875rem;
}

.today {
  margin-top: auto;
  padding-top: 3rem;
}

.today p {
  margin: 0;
}

.today-weekday {
  font-size: 1.25rem;
  font-weight: 600;
  color: var(--color-accent-ink);
}

.today-date {
  margin-top: 0.25rem;
  font-size: clamp(3.5rem, 6.4vw, 5.75rem);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.035em;
  color: var(--color-gray-900);
}

.today-pitch {
  margin-top: 1.25rem !important;
  max-width: 36rem;
  font-size: 1.125rem;
  line-height: 1.55;
  color: var(--color-gray-600);
}

/* La semana de ejemplo */
.auth-week {
  grid-area: week;
  padding: 2.75rem clamp(2rem, 5vw, 4.5rem) 2.5rem;
}

.week {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 0.5rem;
}

.day {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  min-height: 10.5rem;
  padding: 0.625rem;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: 12px;
  animation: day-in 520ms cubic-bezier(0.16, 1, 0.3, 1) backwards;
  animation-delay: calc(var(--i) * 55ms + 120ms);
}

/* Hoy se posa el último y se queda en petróleo */
.day.is-today {
  background: var(--color-accent-wash);
  border-color: var(--color-accent-tint);
  animation-delay: 520ms;
}

.day-name {
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-gray-500);
}

.day-num {
  font-size: 1.5rem;
  font-weight: 700;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  color: var(--color-gray-900);
}

.is-today .day-name,
.is-today .day-num {
  color: var(--color-accent-ink);
}

.task {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.375rem;
  margin-top: 0.25rem;
  padding: 0.4375rem 0.5rem;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: 8px;
  font-size: 0.875rem;
  line-height: 1.3;
  color: var(--color-gray-800);
  hyphens: auto;
}

.chip {
  padding: 0.0625rem 0.4375rem;
  border-radius: 9999px;
  font-size: 0.75rem;
  font-weight: 600;
  white-space: nowrap;
}

.chip-urgent {
  background: var(--color-error-wash);
  color: var(--color-error-ink);
}

.chip-soon {
  background: var(--color-amber-wash);
  color: var(--color-amber-ink);
}

.week-note {
  margin: 1rem 0 0;
  font-size: 0.875rem;
  color: var(--color-gray-500);
}

.week-note strong {
  font-weight: 600;
  color: var(--color-accent-ink);
}

/* Formulario */
.auth-panel {
  grid-area: panel;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: calc(3rem + var(--safe-top)) clamp(2rem, 4vw, 4rem) 3rem;
  background: var(--color-surface);
  border-left: 1px solid var(--color-line);
}

.auth-form {
  width: 100%;
  max-width: 24rem;
}

.auth-form h1 {
  margin: 0;
  font-size: 2rem;
}

.auth-lead {
  margin: 0.5rem 0 0;
  color: var(--color-gray-500);
}

.auth-body {
  margin-top: 2rem;
}

.auth-footer {
  margin-top: 1.75rem;
  text-align: center;
  color: var(--color-gray-500);
}

.auth-footer :deep(p) {
  margin: 0;
}

.auth-footer :deep(a) {
  font-weight: 600;
}

@keyframes day-in {
  from {
    opacity: 0;
    transform: translateY(0.5rem);
  }
}

@media (prefers-reduced-motion: reduce) {
  .day {
    animation: none;
  }
}

/* Portátiles: cinco días, para que los títulos quepan sin partirse */
@media (max-width: 1400px) {
  .week {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }

  .day:nth-child(n + 6) {
    display: none;
  }
}

/* Tableta y móvil: hoy arriba, el formulario en medio y la semana debajo */
@media (max-width: 960px) {
  .auth {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto 1fr;
    grid-template-areas:
      'intro'
      'panel'
      'week';
  }

  /* En tableta, todo se alinea con la columna del formulario */
  .auth-intro,
  .auth-week {
    --gutter: max(1.25rem, calc((100% - 30rem) / 2));
  }

  .auth-intro {
    padding: calc(1.25rem + var(--safe-top)) var(--gutter) 1.25rem;
  }

  .today {
    padding-top: 1.75rem;
  }

  .today-weekday {
    font-size: 1rem;
  }

  .today-date {
    font-size: 2.25rem;
    letter-spacing: -0.025em;
  }

  .today-pitch {
    display: none;
  }

  .auth-panel {
    padding: 1.75rem 1.25rem 2rem;
    border-left: 0;
    border-top: 1px solid var(--color-line);
    border-bottom: 1px solid var(--color-line);
  }

  .auth-form {
    max-width: 30rem;
  }

  .auth-form h1 {
    font-size: 1.5rem;
  }

  .auth-week {
    padding: 1.5rem var(--gutter) calc(2rem + var(--safe-bottom));
  }

  /* Hoy y los dos días siguientes */
  .week {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .day:nth-child(n + 4) {
    display: none;
  }

  .day {
    min-height: 0;
  }
}
</style>
