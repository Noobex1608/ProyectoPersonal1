<template>
  <div class="alerts">
    <div class="switch-row">
      <div class="switch-text">
        <label for="alerts-switch" class="switch-label">Avisarme de las entregas</label>
        <p class="help">
          Una vez por cada tarea urgente, cuando falten menos de 72 horas. Por Telegram llega además,
          el domingo por la noche, el resumen de tus gastos y de las entregas de la semana siguiente.
          Si a una tarea le pones recordatorios («Recordarme»), te avisa solo cuando elegiste.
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

    <ul class="channels" aria-label="Por dónde te llegan">
      <li class="channel">
        <div class="channel-text">
          <p class="channel-name">
            <BellAlertIcon class="channel-icon" aria-hidden="true" />
            Notificaciones en este dispositivo
          </p>
          <p class="help">{{ deviceHelp }}</p>
        </div>
        <button
          v-if="push.state.value === 'off' || push.state.value === 'on'"
          type="button"
          class="btn btn-secondary"
          :disabled="push.busy.value"
          @click="togglePush"
        >
          {{ push.busy.value ? 'Un momento…' : push.state.value === 'on' ? 'Desactivar' : 'Activar' }}
        </button>
      </li>
      <li class="channel">
        <div class="channel-text">
          <p class="channel-name">
            <ChatBubbleLeftRightIcon class="channel-icon" aria-hidden="true" />
            Telegram
          </p>
          <p class="help">{{ telegramLinked ? 'Vinculado: los avisos llegan también al bot.' : 'Sin vincular.' }}</p>
        </div>
        <button v-if="!telegramLinked" type="button" class="btn-text" @click="emit('link-telegram')">Vincular</button>
      </li>
    </ul>

    <p v-if="alertsOn && !telegramLinked && !push.isOn.value" class="note is-info">
      <InformationCircleIcon class="note-icon" aria-hidden="true" />
      <span>No te llegará ningún aviso hasta que actives las notificaciones en este dispositivo o vincules Telegram.</span>
    </p>
    <p v-if="pushError" class="note is-error" role="alert">
      <InformationCircleIcon class="note-icon" aria-hidden="true" />
      <span>{{ pushError }}</span>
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
import { computed, onMounted, ref } from 'vue'
import { OFFLINE_QUEUED_MESSAGE } from '@/utils/networkError'
import { BellAlertIcon, ChatBubbleLeftRightIcon, InformationCircleIcon } from '@heroicons/vue/24/outline'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { usePushNotifications } from '@/composables/usePushNotifications'
import { formatMoney } from '@/utils/expenses'

/** Paso «Avisos y presupuesto»: activar los avisos y elegir por dónde llegan. */
defineProps<{
  telegramLinked: boolean
  weeklyBudget: number | null
}>()

const emit = defineEmits<{ 'link-telegram': [] }>()

const authStore = useAuthStore()
const { success, info, error } = useToast()
const push = usePushNotifications()

const alertsOn = computed(() => !!authStore.profile?.notification_enabled)
const saving = ref(false)
const pushError = ref('')

const deviceHelp = computed(() => {
  switch (push.state.value) {
    case 'on': return 'Activadas: los avisos llegan aquí aunque la app esté cerrada.'
    case 'off': return 'Recibe los avisos aquí, sin necesidad de Telegram.'
    case 'denied': return 'Bloqueaste las notificaciones de Apunta. Permítelas en los ajustes del navegador para activarlas.'
    case 'ios-install': return 'En iPhone y iPad, primero instala la app en la pantalla de inicio y ábrela desde ahí.'
    case 'unsupported': return 'Este navegador no admite notificaciones push.'
    default: return 'Comprobando…'
  }
})

onMounted(() => push.refresh())

async function setAlerts(on: boolean) {
  const result = await authStore.updateProfile({ notification_enabled: on })
  if (result?.error) {
    error('No se pudo cambiar los avisos. Inténtalo de nuevo.')
    return false
  }
  if (result?.queued) info(OFFLINE_QUEUED_MESSAGE)
  return true
}

async function toggle() {
  saving.value = true
  try {
    if (await setAlerts(!alertsOn.value)) success(alertsOn.value ? 'Avisos activados' : 'Avisos desactivados')
  } finally {
    saving.value = false
  }
}

async function togglePush() {
  pushError.value = ''
  if (push.state.value === 'on') {
    await push.disable()
    success('Ya no recibirás avisos en este dispositivo')
    return
  }
  const problem = await push.enable()
  if (problem) {
    pushError.value = problem
    return
  }
  // Activar las notificaciones aquí activa también los avisos
  if (!alertsOn.value) await setAlerts(true)
  success('Notificaciones activadas en este dispositivo')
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
  background: var(--color-accent-strong);
}

.switch:disabled {
  opacity: 0.6;
  cursor: wait;
}

.switch:focus-visible {
  outline: 2px solid var(--color-accent);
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

.channels {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--color-line);
  border-radius: 10px;
}

.channel {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1rem;
  padding: 0.75rem 0.875rem;
}

.channel + .channel {
  border-top: 1px solid var(--color-line);
}

.channel-text {
  min-width: 0;
}

.channel-name {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  margin: 0;
  font-size: 0.9375rem;
  font-weight: 600;
  color: var(--color-gray-900);
}

.channel-icon {
  width: 1.125rem;
  height: 1.125rem;
  color: var(--color-gray-500);
}

.channel .btn {
  flex-shrink: 0;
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
