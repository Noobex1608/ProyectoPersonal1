<template>
  <div class="pomo" :class="{ 'is-break': pomodoro.isBreak }" role="group" aria-label="Pomodoro">
    <div class="pomo-readout">
      <span class="pomo-phase">
        {{ pomodoro.running || !pomodoro.started ? pomodoro.phaseLabel : 'En pausa' }}
        <template v-if="!pomodoro.isBreak"> · bloque {{ pomodoro.cycleBlock }} de 4</template>
      </span>
      <span class="pomo-time" aria-live="off">{{ pomodoro.display }}</span>
    </div>
    <span class="pomo-meter" aria-hidden="true">
      <span class="pomo-track">
        <span class="pomo-fill" :style="{ transform: `scaleX(${pomodoro.progress})` }"></span>
      </span>
      <span class="pomo-ticks">
        <span
          v-for="n in 4"
          :key="n"
          class="pomo-tick"
          :class="{ done: n <= pomodoro.completed, current: !pomodoro.isBreak && n === pomodoro.completed + 1 }"
        ></span>
      </span>
    </span>
    <div class="pomo-actions">
      <button type="button" class="btn btn-primary" @click="toggle">
        <PauseIcon v-if="pomodoro.running" class="btn-icon" />
        <PlayIcon v-else class="btn-icon" />
        {{ pomodoro.running ? 'Pausar' : pomodoro.started ? 'Reanudar' : 'Iniciar' }}
      </button>
      <button
        type="button"
        class="btn-icon-only"
        :aria-label="pomodoro.isBreak ? 'Saltar el descanso' : 'Terminar el bloque'"
        :title="pomodoro.isBreak ? 'Saltar el descanso' : 'Terminar el bloque'"
        @click="pomodoro.skip()"
      >
        <ForwardIcon class="btn-icon" />
      </button>
      <button
        type="button"
        class="btn-icon-only"
        aria-label="Reiniciar el ciclo"
        title="Reiniciar el ciclo"
        :disabled="!pomodoro.started && pomodoro.completed === 0"
        @click="pomodoro.reset()"
      >
        <ArrowPathIcon class="btn-icon" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ArrowPathIcon, ForwardIcon } from '@heroicons/vue/24/outline'
import { PauseIcon, PlayIcon } from '@heroicons/vue/24/solid'
import { usePomodoroStore } from '@/stores/pomodoro'

/** Pomodoro de la cabecera. `label` es la entrega que se está estudiando. */
const props = defineProps<{ label: string | null }>()

const pomodoro = usePomodoroStore()

function toggle() {
  if (!pomodoro.running && props.label) pomodoro.setLabel(props.label)
  pomodoro.toggle()
}
</script>

<style scoped src="./study-ui.css"></style>

<style scoped>
.pomo {
  display: grid;
  grid-template-columns: auto 11rem auto;
  align-items: center;
  gap: 1rem;
}

.pomo-readout {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  line-height: 1.1;
}

.pomo-phase {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--color-primary-ink);
}

.is-break .pomo-phase {
  color: var(--color-success-ink);
}

.pomo-time {
  font-size: 2rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
  color: var(--color-gray-900);
}

.pomo-meter {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

/* Los cuatro bloques del ciclo: hechos en tomate, el actual con borde */
.pomo-ticks {
  display: flex;
  gap: 0.25rem;
}

.pomo-tick {
  flex: 1;
  height: 4px;
  border-radius: 9999px;
  background: var(--color-surface-muted);
  transition: background 400ms cubic-bezier(0.16, 1, 0.3, 1);
}

.pomo-tick.done {
  background: var(--color-primary-strong);
}

.pomo-tick.current {
  background: var(--color-primary-tint);
}

.pomo-track {
  height: 6px;
  border-radius: 9999px;
  background: var(--color-surface-muted);
  overflow: hidden;
}

.pomo-fill {
  display: block;
  height: 100%;
  background: linear-gradient(135deg, var(--color-tomato), var(--color-sandy));
  transform-origin: left center;
  transition: transform 1s linear, background 600ms cubic-bezier(0.16, 1, 0.3, 1);
}

.is-break .pomo-fill {
  background: var(--color-success-strong);
}

.pomo-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

@media (max-width: 1279px) {
  .pomo {
    grid-template-columns: auto 7rem auto;
  }
}

@media (max-width: 899px) {
  .pomo {
    grid-template-columns: auto 1fr auto;
    gap: 0.75rem;
  }

  .pomo-readout {
    align-items: flex-start;
  }

  .pomo-time {
    font-size: 1.5rem;
  }
}

@media (max-width: 480px) {
  .pomo-actions .btn {
    padding: 0.5625rem 0.75rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pomo-fill,
  .pomo-tick {
    transition: none;
  }
}
</style>
