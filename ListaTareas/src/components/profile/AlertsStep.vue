<template>
  <div class="alerts">
    <div class="switch-row">
      <div class="switch-text">
        <label for="alerts-switch" class="switch-label">Avisarme por Telegram</label>
        <p class="help">
          Una vez por cada tarea urgente, cuando falten menos de 72 horas. Y el domingo por la noche,
          el resumen de tus gastos y de las entregas de la semana siguiente.
        </p>
      </div>
      <button
        id="alerts-switch"
        type="button"
        role="switch"
        class="switch"
        :aria-checked="alertsOn"
        :disabled="saving"
        @click="toggle"
      >
        <span class="switch-knob"></span>
      </button>
    </div>

    <p v-if="alertsOn && !telegramLinked" class="note is-info">
      <InformationCircleIcon class="note-icon" aria-hidden="true" />
      <span>
        Los avisos salen por Telegram: no te llegará ninguno hasta que lo vincules.
        <button type="button" class="btn-text inline" @click="emit('link-telegram')">Vincular Telegram</button>
      </span>
    </p>

    <div class="budget">
      <p class="budget-text">
        <template v-if="weeklyBudget !== null">
          Presupuesto semanal: <strong>{{ formatMoney(weeklyBudget) }}</strong>. El resumen del domingo compara tus gastos con él.
        </template>
        <template v-else>
          Sin presupuesto semanal. Si pones uno, el resumen del domingo te dice cuánto te queda.
        </template>
      </p>
      <RouterLink to="/expenses" class="btn-text">
        {{ weeklyBudget !== null ? 'Cambiar en Gastos' : 'Ponerlo en Gastos' }}
      </RouterLink>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { OFFLINE_QUEUED_MESSAGE } from '@/utils/networkError'
import { InformationCircleIcon } from '@heroicons/vue/24/outline'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { formatMoney } from '@/utils/expenses'

/** Paso «Avisos y presupuesto»: activar los avisos por Telegram. */
defineProps<{
  telegramLinked: boolean
  weeklyBudget: number | null
}>()

const emit = defineEmits<{ 'link-telegram': [] }>()

const authStore = useAuthStore()
const { success, info, error } = useToast()

const alertsOn = computed(() => !!authStore.profile?.notification_enabled)
const saving = ref(false)

async function toggle() {
  saving.value = true
  try {
    const result = await authStore.updateProfile({ notification_enabled: !alertsOn.value })
    if (result?.error) {
      error('No se pudo cambiar los avisos. Inténtalo de nuevo.')
      return
    }
    if (result?.queued) info(OFFLINE_QUEUED_MESSAGE)
    else success(alertsOn.value ? 'Avisos activados' : 'Avisos desactivados')
  } finally {
    saving.value = false
  }
}
</script>

<style scoped src="./profile-ui.css"></style>

<style scoped>
/* Avisos */
.alerts {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.switch-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1.5rem;
}

.switch-text {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.switch {
  position: relative;
  flex-shrink: 0;
  width: 2.75rem;
  height: 1.5rem;
  margin-top: 0.125rem;
  border: none;
  border-radius: 9999px;
  background: var(--color-gray-300);
  cursor: pointer;
  transition: background var(--transition-base);
}

.switch[aria-checked='true'] {
  background: var(--color-primary-strong);
}

.switch:disabled {
  opacity: 0.6;
  cursor: wait;
}

.switch:focus-visible {
  outline: 2px solid var(--color-primary-strong);
  outline-offset: 2px;
}

.switch-knob {
  position: absolute;
  top: 0.1875rem;
  left: 0.1875rem;
  width: 1.125rem;
  height: 1.125rem;
  border-radius: 9999px;
  background: var(--color-surface);
  box-shadow: 0 1px 2px rgba(26, 28, 29, 0.2);
  transition: transform var(--transition-base);
}

.switch[aria-checked='true'] .switch-knob {
  transform: translateX(1.25rem);
}

.budget {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  padding-top: 1rem;
  border-top: 1px solid var(--color-line);
}

.budget-text {
  margin: 0;
  max-width: 56ch;
  font-size: 0.875rem;
  line-height: 1.5;
  color: var(--color-gray-600);
}

.budget-text strong {
  color: var(--color-gray-900);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 640px) {
  .switch-row {
    gap: 1rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .switch,
  .switch-knob {
    transition: none;
  }
}
</style>
