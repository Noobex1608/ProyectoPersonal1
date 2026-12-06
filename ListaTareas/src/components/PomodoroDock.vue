<template>
  <Transition name="dock">
    <aside
      v-if="visible"
      class="pomodoro-dock"
      :class="{ 'is-break': pomodoro.isBreak, 'is-paused': !pomodoro.running }"
      aria-label="Pomodoro en curso"
    >
      <RouterLink to="/study-mode" class="dock-main" title="Volver a la mesa de estudio">
        <span class="dock-time">{{ pomodoro.display }}</span>
        <span class="dock-meta">
          <span class="dock-phase">
            {{ pomodoro.running ? pomodoro.phaseLabel : 'En pausa' }}
            <template v-if="!pomodoro.isBreak"> · {{ pomodoro.cycleBlock }} de 4</template>
          </span>
          <span v-if="pomodoro.label" class="dock-label">{{ pomodoro.label }}</span>
        </span>
      </RouterLink>
      <button
        type="button"
        class="dock-btn"
        :aria-label="pomodoro.running ? 'Pausar pomodoro' : 'Reanudar pomodoro'"
        @click="pomodoro.toggle()"
      >
        <PauseIcon v-if="pomodoro.running" class="dock-icon" />
        <PlayIcon v-else class="dock-icon" />
      </button>
      <span class="dock-track" aria-hidden="true">
        <span class="dock-fill" :style="{ transform: `scaleX(${pomodoro.progress})` }"></span>
      </span>
    </aside>
  </Transition>
</template>

<script setup lang="ts">
import { computed, watchEffect, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { PauseIcon, PlayIcon } from '@heroicons/vue/24/solid'
import { usePomodoroStore } from '@/stores/pomodoro'
import { useAuthStore } from '@/stores/auth'

const pomodoro = usePomodoroStore()
const authStore = useAuthStore()
const route = useRoute()

// En la mesa de estudio el temporizador ya está en la cabecera
const visible = computed(
  () => !!authStore.user && pomodoro.started && route.name !== 'study-mode'
)

// En el móvil la barra tapa el final de la página: se deja hueco debajo
watchEffect(() => {
  document.body.classList.toggle('has-pomodoro-dock', visible.value)
})
onUnmounted(() => document.body.classList.remove('has-pomodoro-dock'))
</script>

<style scoped>
.pomodoro-dock {
  view-transition-name: pomodoro-dock;
  position: fixed;
  right: 1.25rem;
  bottom: calc(1.25rem + var(--safe-bottom));
  z-index: 60;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  max-width: min(22rem, calc(100vw - 2.5rem));
  padding: 0.5rem 0.5rem 0.625rem 1rem;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: 12px;
  box-shadow: 0 8px 24px -8px rgba(26, 28, 29, 0.25), 0 2px 4px rgba(26, 28, 29, 0.06);
  overflow: hidden;
}

.dock-main {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
  flex: 1;
  color: var(--color-gray-900);
  text-decoration: none;
  border-radius: 6px;
}

.dock-main:hover {
  text-decoration: none;
  color: var(--color-gray-900);
}

.dock-main:focus-visible,
.dock-btn:focus-visible {
  outline: 2px solid var(--color-primary-strong);
  outline-offset: 2px;
}

.dock-time {
  font-size: 1.5rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.01em;
}

.is-paused .dock-time {
  color: var(--color-gray-600);
}

.dock-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.25;
}

.dock-phase {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--color-primary-ink);
}

.is-break .dock-phase {
  color: var(--color-success-ink);
}

.dock-label {
  font-size: 0.75rem;
  color: var(--color-gray-600);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dock-btn {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border: none;
  border-radius: 8px;
  background: var(--color-primary-strong);
  color: #fff;
  cursor: pointer;
  transition: background var(--transition-fast);
}

.dock-btn:hover {
  background: var(--color-primary-deep);
}

.dock-icon {
  width: 1.125rem;
  height: 1.125rem;
}

.dock-track {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 3px;
  background: var(--color-surface-muted);
}

.dock-fill {
  display: block;
  height: 100%;
  background: linear-gradient(135deg, var(--color-tomato), var(--color-sandy));
  transform-origin: left center;
  transition: transform 1s linear;
}

.is-break .dock-fill {
  background: var(--color-success-strong);
}

.dock-enter-active,
.dock-leave-active {
  transition: opacity 200ms cubic-bezier(0.16, 1, 0.3, 1), transform 200ms cubic-bezier(0.16, 1, 0.3, 1);
}

.dock-enter-from,
.dock-leave-to {
  opacity: 0;
  transform: translateY(8px);
}

@media (max-width: 640px) {
  :global(body.has-pomodoro-dock) {
    padding-bottom: calc(5rem + var(--safe-bottom));
  }

  .pomodoro-dock {
    right: 0.75rem;
    left: 0.75rem;
    bottom: calc(0.75rem + var(--safe-bottom));
    max-width: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dock-fill,
  .dock-enter-active,
  .dock-leave-active {
    transition: none;
  }
}
</style>
