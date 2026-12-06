<template>
  <section class="card" aria-labelledby="appearance-title">
    <h2 id="appearance-title" class="card-title">Apariencia</h2>
    <p class="card-lead">Se guarda en este dispositivo.</p>
    <div class="segmented" role="radiogroup" aria-labelledby="appearance-title">
      <label v-for="option in options" :key="option.value" class="segment" :class="{ 'is-active': preference === option.value }">
        <input
          type="radio"
          name="theme"
          class="visually-hidden"
          :value="option.value"
          :checked="preference === option.value"
          @change="setPreference(option.value)"
        />
        <component :is="option.icon" class="segment-icon" aria-hidden="true" />
        {{ option.label }}
      </label>
    </div>
    <p v-if="preference === 'auto'" class="card-note">
      Ahora mismo en {{ resolved === 'dark' ? 'oscuro' : 'claro' }}, como tu {{ deviceWord }}.
    </p>
  </section>
</template>

<script setup lang="ts">
import { ComputerDesktopIcon, MoonIcon, SunIcon } from '@heroicons/vue/24/outline'
import { useTheme, type ThemePreference } from '@/composables/useTheme'

/** Tarjeta «Apariencia» del perfil: tema claro, oscuro o el del sistema. */

const { preference, resolved, setPreference } = useTheme()

const options: { value: ThemePreference; label: string; icon: typeof SunIcon }[] = [
  { value: 'light', label: 'Claro', icon: SunIcon },
  { value: 'dark', label: 'Oscuro', icon: MoonIcon },
  { value: 'auto', label: 'Automático', icon: ComputerDesktopIcon }
]

const deviceWord = /Android|iPhone|iPad/i.test(navigator.userAgent) ? 'móvil' : 'equipo'
</script>

<style scoped src="./settings-card.css"></style>

<style scoped>
.segmented {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  padding: 0.25rem;
  background: var(--color-surface-muted);
  border-radius: 10px;
}

.segment {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: 2.5rem;
  padding: 0 0.875rem;
  border-radius: 7px;
  font-size: 0.9375rem;
  font-weight: 600;
  color: var(--color-gray-600);
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast);
}

.segment:hover {
  color: var(--color-gray-900);
}

.segment.is-active {
  background: var(--color-surface);
  color: var(--color-primary-ink);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
}

.segment:has(input:focus-visible) {
  outline: 2px solid var(--color-primary-strong);
  outline-offset: 2px;
}

.segment-icon {
  width: 1.125rem;
  height: 1.125rem;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
