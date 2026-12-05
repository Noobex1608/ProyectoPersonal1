<template>
  <div class="profile-view">
    <NavBar />

    <main class="setup">
      <header class="setup-head">
        <h1>{{ greeting }}</h1>
        <p class="lead">{{ leadText }}</p>
        <div class="progress">
          <div
            class="progress-track"
            role="progressbar"
            aria-label="Puesta a punto"
            :aria-valuenow="doneCount"
            aria-valuemin="0"
            :aria-valuemax="steps.length"
            :aria-valuetext="`${doneCount} de ${steps.length} pasos listos`"
          >
            <span class="progress-fill" :style="{ transform: `scaleX(${doneCount / steps.length})` }"></span>
          </div>
          <span class="progress-label">{{ doneCount }} de {{ steps.length }} listos</span>
        </div>
      </header>

      <ol class="steps">
        <li
          v-for="(step, index) in steps"
          :key="step.id"
          class="step"
          :class="[`is-${step.state}`, { 'is-open': openStep === step.id }]"
        >
          <h2 class="step-heading">
            <button
              :id="`step-${step.id}-head`"
              type="button"
              class="step-head"
              :aria-expanded="openStep === step.id"
              :aria-controls="`step-${step.id}-body`"
              @click="toggleStep(step.id)"
            >
              <span class="step-num" aria-hidden="true">
                <CheckIcon v-if="step.state === 'done'" class="step-check" />
                <template v-else>{{ index + 1 }}</template>
              </span>
              <span class="step-text">
                <span class="step-title">{{ step.title }}</span>
                <span class="step-summary"><span v-for="(part, i) in step.summary" :key="i" class="part">{{ i > 0 ? '· ' : '' }}{{ part }}</span></span>
              </span>
              <span class="pill" :class="`pill-${step.state}`">{{ pillText[step.state] }}</span>
              <ChevronDownIcon class="step-chevron" aria-hidden="true" />
            </button>
          </h2>

          <Transition name="reveal">
            <div
              v-if="openStep === step.id"
              :id="`step-${step.id}-body`"
              class="step-body"
              role="region"
              :aria-labelledby="`step-${step.id}-head`"
            >
              <!-- 1. Nombre -->
              <form v-if="step.id === 'name'" class="name-form" novalidate @submit.prevent="saveName">
                <div class="field">
                  <label for="full-name">Nombre</label>
                  <input id="full-name" v-model.trim="fullName" type="text" autocomplete="name" placeholder="Cómo quieres que te llamemos" />
                </div>
                <div class="field">
                  <label for="email">Correo</label>
                  <input id="email" type="email" :value="profile?.email" disabled aria-describedby="email-help" />
                  <p id="email-help" class="help">El correo con el que entras no se puede cambiar.</p>
                </div>
                <div class="form-actions">
                  <button type="submit" class="btn btn-primary" :disabled="savingName || !nameChanged">
                    {{ savingName ? 'Guardando…' : 'Guardar nombre' }}
                  </button>
                </div>
              </form>

              <!-- 2. Telegram -->
              <TelegramIntegration v-else-if="step.id === 'telegram'" v-model:telegram-id="telegramId" />

              <!-- 3. Moodle -->
              <template v-else-if="step.id === 'moodle'">
                <form v-if="!isMoodleConfigured" class="moodle-form" novalidate @submit.prevent="connectMoodle">
                  <div class="how">
                    <p class="how-title">Dónde está el enlace</p>
                    <ol class="how-steps">
                      <li>Entra en tu Moodle y abre <strong>Calendario</strong></li>
                      <li>Pulsa <strong>Exportar calendario</strong> (o «iCal»)</li>
                      <li>Elige todos los eventos y copia la URL que te da</li>
                    </ol>
                  </div>
                  <div class="field">
                    <label for="moodle-url">Enlace del calendario</label>
                    <input
                      id="moodle-url"
                      v-model.trim="moodleUrlInput"
                      type="url"
                      inputmode="url"
                      placeholder="https://campus.tu-universidad.edu/calendar/export_execute.php?…"
                    />
                  </div>
                  <div class="form-actions">
                    <button type="submit" class="btn btn-primary" :disabled="!moodleUrlInput || moodleSyncing">
                      {{ moodleSyncing ? 'Conectando…' : 'Conectar y traer entregas' }}
                    </button>
                  </div>
                </form>

                <div v-else class="moodle-on">
                  <dl class="facts">
                    <div>
                      <dt>Calendario</dt>
                      <dd class="url" :title="moodleUrl ?? ''">{{ moodleHost }}</dd>
                    </div>
                    <div>
                      <dt>Última sincronización</dt>
                      <dd>{{ lastSyncDate ? formatDateTime(lastSyncDate) : 'En esta sesión, todavía no' }}</dd>
                    </div>
                  </dl>

                  <p v-if="syncResult" class="note" :class="syncResult.errors.length ? 'is-error' : 'is-ok'" role="status">
                    <ExclamationTriangleIcon v-if="syncResult.errors.length" class="note-icon" aria-hidden="true" />
                    <CheckCircleIcon v-else class="note-icon" aria-hidden="true" />
                    <span>
                      {{ syncSummary }}
                      <template v-if="syncResult.errors.length"> {{ syncResult.errors[0] }}</template>
                    </span>
                  </p>

                  <div v-if="!confirmingMoodle" class="form-actions">
                    <button type="button" class="btn btn-primary" :disabled="moodleSyncing" @click="syncMoodleTasks()">
                      <ArrowPathIcon class="btn-icon" :class="{ 'is-spinning': moodleSyncing }" aria-hidden="true" />
                      {{ moodleSyncing ? 'Sincronizando…' : 'Sincronizar ahora' }}
                    </button>
                    <button type="button" class="btn-text is-danger" :disabled="moodleSyncing" @click="confirmingMoodle = true">
                      Desconectar Moodle
                    </button>
                  </div>
                  <div v-else class="confirm" role="alertdialog" aria-labelledby="moodle-off-title" aria-describedby="moodle-off-text">
                    <p id="moodle-off-title" class="confirm-title">¿Desconectar Moodle?</p>
                    <p id="moodle-off-text" class="confirm-text">Las tareas que ya importaste se quedan; solo dejarán de llegar las nuevas.</p>
                    <div class="confirm-actions">
                      <button ref="moodleCancel" type="button" class="btn btn-secondary" @click="confirmingMoodle = false">Cancelar</button>
                      <button type="button" class="btn btn-danger" @click="disconnectMoodle">Desconectar</button>
                    </div>
                  </div>
                </div>
              </template>

              <!-- 4. Avisos -->
              <div v-else-if="step.id === 'alerts'" class="alerts">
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
                    :disabled="savingAlerts"
                    @click="toggleAlerts"
                  >
                    <span class="switch-knob"></span>
                  </button>
                </div>

                <p v-if="alertsOn && telegramId === null" class="note is-info">
                  <InformationCircleIcon class="note-icon" aria-hidden="true" />
                  <span>
                    Los avisos salen por Telegram: no te llegará ninguno hasta que lo vincules.
                    <button type="button" class="btn-text inline" @click="openStep = 'telegram'">Vincular Telegram</button>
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
            </div>
          </Transition>
        </li>
      </ol>

      <footer class="account">
        <span v-if="memberSince" class="account-since">Cuenta creada en {{ memberSince }}</span>
        <button v-if="!showDelete" type="button" class="btn-text is-danger" @click="showDelete = true">Eliminar cuenta</button>
      </footer>
      <div v-if="showDelete" class="confirm delete" role="region" aria-labelledby="delete-title">
        <p id="delete-title" class="confirm-title">Eliminar la cuenta todavía no está disponible</p>
        <p id="delete-text" class="confirm-text">
          Cuando lo esté, borrará tus tareas, gastos y apuntes y no se podrá deshacer. Mientras tanto puedes
          desvincular Telegram y desconectar Moodle desde los pasos de arriba.
        </p>
        <div class="confirm-actions">
          <button ref="deleteClose" type="button" class="btn btn-secondary" @click="showDelete = false">Entendido</button>
        </div>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted } from 'vue'
import {
  CheckIcon,
  ChevronDownIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon
} from '@heroicons/vue/24/outline'
import { useAuthStore } from '../stores/auth'
import { useToast } from '../composables/useToast'
import { useMoodleSync } from '../composables/useMoodleSync'
import { supabase } from '../lib/supabase'
import { formatMoney } from '../utils/expenses'
import NavBar from '../components/NavBar.vue'
import TelegramIntegration from '../components/TelegramIntegration.vue'

type StepId = 'name' | 'telegram' | 'moodle' | 'alerts'
type StepState = 'done' | 'next' | 'pending'

const authStore = useAuthStore()
const { success, error } = useToast()

const {
  syncing: moodleSyncing,
  lastSyncDate,
  syncResult,
  moodleUrl,
  isMoodleConfigured,
  saveMoodleUrl,
  removeMoodleConfig,
  syncMoodleTasks
} = useMoodleSync()

const profile = computed(() => authStore.profile)

const fullName = ref(profile.value?.full_name ?? '')
const savingName = ref(false)
const telegramId = ref<number | null>(null)
const moodleUrlInput = ref('')
const confirmingMoodle = ref(false)
const moodleCancel = ref<HTMLButtonElement | null>(null)
const savingAlerts = ref(false)
const showDelete = ref(false)
const deleteClose = ref<HTMLButtonElement | null>(null)
const openStep = ref<StepId | null>(null)

const nameChanged = computed(() => fullName.value !== (profile.value?.full_name ?? ''))
const alertsOn = computed(() => !!profile.value?.notification_enabled)
const weeklyBudget = computed(() => {
  const value = profile.value?.weekly_budget
  return value === null || value === undefined ? null : Number(value)
})

const firstName = computed(() => (profile.value?.full_name ?? '').trim().split(/\s+/)[0] ?? '')

const moodleHost = computed(() => {
  if (!moodleUrl.value) return ''
  try {
    return new URL(moodleUrl.value).host
  } catch {
    return moodleUrl.value
  }
})

const steps = computed(() => {
  const name = profile.value?.full_name?.trim()
  const list: Array<{ id: StepId; title: string; summary: string[]; done: boolean }> = [
    {
      id: 'name',
      title: 'Tu nombre',
      summary: name ? [name, profile.value?.email ?? ''] : ['Así te saludan Apunta y el bot'],
      done: !!name
    },
    {
      id: 'telegram',
      title: 'Vincular Telegram',
      summary: telegramId.value !== null
        ? ['Vinculado: el bot crea tus tareas y te manda los avisos']
        : ['Para crear tareas con un audio y recibir los avisos'],
      done: telegramId.value !== null
    },
    {
      id: 'moodle',
      title: 'Conectar Moodle',
      summary: isMoodleConfigured.value
        ? [`Conectado a ${moodleHost.value}`]
        : ['Pega el enlace del calendario y tus entregas llegan solas'],
      done: isMoodleConfigured.value
    },
    {
      id: 'alerts',
      title: 'Avisos y presupuesto',
      summary: alertsSummary(),
      done: alertsOn.value && telegramId.value !== null
    }
  ]

  const nextId = list.find(s => !s.done)?.id
  return list.map(s => ({
    ...s,
    state: (s.done ? 'done' : s.id === nextId ? 'next' : 'pending') as StepState
  }))
})

function alertsSummary(): string[] {
  const budget = weeklyBudget.value !== null ? [`${formatMoney(weeklyBudget.value)} por semana`] : []
  if (!alertsOn.value) return ['Desactivados: no te llegará ningún aviso', ...budget]
  if (telegramId.value === null) return ['Activados; empezarán a llegar cuando vincules Telegram', ...budget]
  return ['Urgentes con 72 h de margen', 'resumen del domingo', ...budget]
}

const pillText: Record<StepState, string> = { done: 'Hecho', next: 'Siguiente', pending: 'Pendiente' }

const doneCount = computed(() => steps.value.filter(s => s.state === 'done').length)

const greeting = computed(() => (firstName.value ? `Hola, ${firstName.value}` : 'Tu perfil'))

const leadText = computed(() => {
  const missing = steps.value
    .filter(s => s.state !== 'done')
    .map(s => s.id)
    // Con los avisos activados, solo falta Telegram: no se nombra dos veces
    .filter(id => !(id === 'alerts' && alertsOn.value))
  if (missing.length === 0) return 'Todo listo: tus entregas llegan de Moodle y Apunta te avisa por Telegram.'
  const phrases: Record<StepId, string> = {
    name: 'poner tu nombre',
    telegram: 'vincular Telegram',
    moodle: 'conectar Moodle',
    alerts: 'activar los avisos'
  }
  const parts = missing.map(id => phrases[id])
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`
  return `Te falta ${list} para sacarle todo el partido a Apunta.`
})

const memberSince = computed(() => {
  const created = profile.value?.created_at
  if (!created) return ''
  return new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric' }).format(new Date(created))
})

const syncSummary = computed(() => {
  const r = syncResult.value
  if (!r) return ''
  if (r.errors.length) return 'La sincronización falló.'
  if (r.added > 0) return `${r.added} ${r.added === 1 ? 'entrega nueva' : 'entregas nuevas'}; ${r.skipped} ya estaban.`
  if (r.skipped > 0) return `Nada nuevo: las ${r.skipped} entregas ya estaban.`
  return 'No había entregas en el calendario.'
})

onMounted(async () => {
  if (authStore.user) {
    const { data } = await supabase
      .from('profiles')
      .select('telegram_id')
      .eq('id', authStore.user.id)
      .single()
    telegramId.value = data?.telegram_id == null ? null : Number(data.telegram_id)
  }
  openStep.value = steps.value.find(s => s.state === 'next')?.id ?? null
})

// Si el perfil llega después de montar la vista, se rellena el nombre
watch(() => profile.value?.full_name, (value) => {
  if (!savingName.value) fullName.value = value ?? ''
})

// Al vincular Telegram, la vista pasa sola al siguiente paso pendiente
watch(telegramId, (value, previous) => {
  if (previous === null && value !== null && openStep.value === 'telegram') {
    success('Telegram vinculado')
    openStep.value = steps.value.find(s => s.state === 'next')?.id ?? null
  }
})

watch(confirmingMoodle, async (open) => {
  if (open) {
    await nextTick()
    moodleCancel.value?.focus()
  }
})

watch(showDelete, async (open) => {
  if (open) {
    await nextTick()
    deleteClose.value?.focus()
  }
})

function toggleStep(id: StepId) {
  openStep.value = openStep.value === id ? null : id
}

async function saveName() {
  savingName.value = true
  try {
    const result = await authStore.updateProfile({ full_name: fullName.value || null })
    if (result?.error) {
      error('No se pudo guardar el nombre. Inténtalo de nuevo.')
      return
    }
    success('Nombre guardado')
  } finally {
    savingName.value = false
  }
}

async function toggleAlerts() {
  savingAlerts.value = true
  try {
    const result = await authStore.updateProfile({ notification_enabled: !alertsOn.value })
    if (result?.error) {
      error('No se pudo cambiar los avisos. Inténtalo de nuevo.')
      return
    }
    success(alertsOn.value ? 'Avisos activados' : 'Avisos desactivados')
  } finally {
    savingAlerts.value = false
  }
}

async function connectMoodle() {
  if (!moodleUrlInput.value) return
  const saved = await saveMoodleUrl(moodleUrlInput.value)
  if (saved) {
    moodleUrlInput.value = ''
    await syncMoodleTasks()
  }
}

async function disconnectMoodle() {
  const removed = await removeMoodleConfig()
  if (removed) confirmingMoodle.value = false
}

function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}
</script>

<style scoped>
.profile-view {
  min-height: 100vh;
  background: var(--color-gray-50);
}

.setup {
  max-width: 55rem;
  margin: 0 auto;
  padding: 1.5rem 1.5rem 4rem;
}

/* Cabecera */
.setup-head h1 {
  margin: 0;
  font-size: 2rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  text-wrap: balance;
}

.lead {
  margin: 0.375rem 0 0;
  max-width: 72ch;
  text-wrap: pretty;
  font-size: 1rem;
  line-height: 1.5;
  color: var(--color-gray-600);
}

.progress {
  display: flex;
  align-items: center;
  gap: 1rem;
  margin: 1.25rem 0 1.5rem;
}

.progress-track {
  flex: 1;
  height: 0.625rem;
  border-radius: 9999px;
  background: var(--color-surface-muted);
  overflow: hidden;
}

.progress-fill {
  display: block;
  height: 100%;
  background: linear-gradient(135deg, var(--color-tomato), var(--color-sandy));
  transform-origin: left center;
  transition: transform 500ms cubic-bezier(0.16, 1, 0.3, 1);
}

.progress-label {
  font-size: 0.875rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* Pasos */
.steps {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
}

.step {
  background: #fff;
  border: 1px solid var(--color-line);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(26, 28, 29, 0.08);
  transition: border-color var(--transition-fast), box-shadow var(--transition-fast);
}

.step.is-open {
  border-color: var(--color-primary-tint);
  box-shadow: 0 4px 12px -4px rgba(26, 28, 29, 0.12);
}

.step-heading {
  margin: 0;
  font-size: inherit;
  font-weight: inherit;
}

.step-head {
  display: grid;
  grid-template-columns: auto 1fr auto auto;
  align-items: center;
  gap: 0.875rem;
  width: 100%;
  padding: 1rem 1.25rem;
  border: none;
  border-radius: 12px;
  background: none;
  font: inherit;
  text-align: left;
  color: inherit;
  cursor: pointer;
}

.step-head:hover .step-title {
  color: var(--color-primary-ink);
}

.step-head:focus-visible {
  outline: 2px solid var(--color-primary-strong);
  outline-offset: -2px;
}

.step-num {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border-radius: 9999px;
  font-size: 0.875rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.is-done .step-num {
  background: var(--color-success-strong);
  color: #fff;
}

.is-next .step-num {
  background: var(--color-primary-strong);
  color: #fff;
}

.is-pending .step-num {
  border: 2px solid var(--color-gray-300);
  color: var(--color-gray-500);
}

.step-check {
  width: 1.125rem;
  height: 1.125rem;
  stroke-width: 2.5;
}

.step-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.step-title {
  font-size: 1.125rem;
  font-weight: 600;
  line-height: 1.3;
  color: var(--color-gray-900);
  transition: color var(--transition-fast);
}

.step-summary {
  display: flex;
  flex-wrap: wrap;
  column-gap: 0.25rem;
  margin-top: 0.125rem;
  font-weight: 400;
  font-size: 0.875rem;
  line-height: 1.4;
  color: var(--color-gray-600);
  overflow-wrap: anywhere;
}

.step-summary .part {
  white-space: nowrap;
}

@media (max-width: 640px) {
  .step-summary .part {
    white-space: normal;
  }
}

.is-done .step-title {
  color: var(--color-gray-600);
}

.pill {
  padding: 0.1875rem 0.625rem;
  border-radius: 9999px;
  font-size: 0.75rem;
  font-weight: 600;
  white-space: nowrap;
}

.pill-done {
  background: var(--color-success-wash);
  color: var(--color-success-strong);
}

.pill-next {
  background: var(--color-primary-wash);
  color: var(--color-primary-ink);
}

.pill-pending {
  background: var(--color-surface-muted);
  color: var(--color-gray-600);
}

.step-chevron {
  width: 1.125rem;
  height: 1.125rem;
  color: var(--color-gray-500);
  transition: transform var(--transition-base);
}

.is-open .step-chevron {
  transform: rotate(180deg);
}

.step-body {
  padding: 0.25rem 1.25rem 1.5rem 4.125rem;
}

.reveal-enter-active {
  transition: opacity 220ms cubic-bezier(0.16, 1, 0.3, 1), transform 220ms cubic-bezier(0.16, 1, 0.3, 1);
}

.reveal-enter-from {
  opacity: 0;
  transform: translateY(-4px);
}

/* Formularios */
.name-form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
  gap: 1rem 1.5rem;
}

.name-form .form-actions {
  grid-column: 1 / -1;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.field label,
.switch-label {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-gray-800);
}

.field input {
  width: 100%;
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--color-gray-300);
  border-radius: 8px;
  background: #fff;
  font-size: 1rem;
  color: var(--color-gray-900);
  transition: border-color var(--transition-fast), box-shadow var(--transition-fast);
}

.field input::placeholder {
  color: var(--color-gray-500);
}

.field input:focus {
  outline: none;
  border-color: var(--color-primary-strong);
  box-shadow: 0 0 0 3px var(--color-primary-wash);
}

.field input:disabled {
  background: var(--color-gray-50);
  color: var(--color-gray-600);
  cursor: not-allowed;
}

.help {
  margin: 0;
  max-width: 62ch;
  font-size: 0.875rem;
  line-height: 1.5;
  color: var(--color-gray-600);
}

.form-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}

/* Moodle */
.moodle-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.how {
  padding: 0.875rem 1rem;
  border-radius: 8px;
  background: var(--color-gray-50);
  border: 1px solid var(--color-line);
}

.how-title {
  margin: 0 0 0.375rem;
  font-size: 0.875rem;
  font-weight: 600;
}

.how-steps {
  margin: 0;
  padding-left: 1.25rem;
  list-style: decimal;
  font-size: 0.875rem;
  line-height: 1.7;
  color: var(--color-gray-600);
}

.how-steps strong {
  color: var(--color-gray-900);
}

.moodle-on {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0.75rem 1.5rem;
  margin: 0;
}

.facts dt {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--color-gray-500);
}

.facts dd {
  margin: 0.125rem 0 0;
  font-size: 1rem;
  color: var(--color-gray-900);
}

.facts .url {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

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
  background: #fff;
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

/* Avisos en línea */
.note {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  margin: 0;
  padding: 0.625rem 0.875rem;
  border-radius: 8px;
  font-size: 0.875rem;
  line-height: 1.5;
}

.note.is-ok {
  background: var(--color-success-wash);
  color: var(--color-success-ink);
}

.note.is-info {
  background: var(--color-primary-wash);
  color: var(--color-primary-ink);
}

.note.is-error {
  background: var(--color-error-wash);
  color: var(--color-error-ink);
}

.note-icon {
  width: 1.125rem;
  height: 1.125rem;
  flex-shrink: 0;
  margin-top: 0.0625rem;
}

/* Confirmaciones en la página */
.confirm {
  max-width: 40rem;
  padding: 1rem 1.25rem;
  border: 1px solid var(--color-error-tint);
  border-radius: 8px;
  background: var(--color-error-wash);
}

.confirm-title {
  margin: 0;
  font-weight: 600;
  color: var(--color-error-ink);
}

.confirm-text {
  margin: 0.25rem 0 0.875rem;
  max-width: 62ch;
  font-size: 0.875rem;
  line-height: 1.5;
  color: var(--color-error-ink);
}

.confirm-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

/* Pie de cuenta */
.account {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  margin-top: 2rem;
  padding-top: 1rem;
  border-top: 1px solid var(--color-line);
}

.account-since {
  font-size: 0.875rem;
  color: var(--color-gray-600);
}

.delete {
  margin-top: 1rem;
}

/* Botones */
.btn {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.625rem 1rem;
  border: 1px solid transparent;
  border-radius: 8px;
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.25;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--transition-fast), border-color var(--transition-fast), color var(--transition-fast);
}

.btn:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.btn-primary {
  background: var(--color-primary-strong);
  color: #fff;
}

.btn-primary:hover:not(:disabled) {
  background: var(--color-primary-ink);
}

.btn-secondary {
  background: #fff;
  border-color: var(--color-gray-300);
  color: var(--color-gray-800);
}

.btn-secondary:hover:not(:disabled) {
  border-color: var(--color-primary-tint);
  background: var(--color-primary-wash);
  color: var(--color-primary-ink);
}

.btn-danger {
  background: var(--color-error-ink);
  color: #fff;
}

.btn-danger:hover:not(:disabled) {
  background: #7f1d1d;
}

.btn-text {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  white-space: nowrap;
  border: none;
  background: none;
  padding: 0.25rem 0.375rem;
  border-radius: 6px;
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-primary-ink);
  text-decoration: none;
  cursor: pointer;
}

.btn-text:hover {
  background: var(--color-primary-wash);
  color: var(--color-primary-ink);
  text-decoration: none;
}

.btn-text:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-text.inline {
  padding: 0 0.25rem;
  margin-left: 0.125rem;
}

.btn-text.is-danger {
  color: var(--color-error-ink);
}

.btn-text.is-danger:hover {
  background: var(--color-error-wash);
}

.btn-icon {
  width: 1.125rem;
  height: 1.125rem;
  flex-shrink: 0;
}

.is-spinning {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.btn:focus-visible,
.btn-text:focus-visible {
  outline: 2px solid var(--color-primary-strong);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .setup {
    padding: 1.5rem 1rem 3rem;
  }

  .setup-head h1 {
    font-size: 1.5rem;
  }

  .step-head {
    grid-template-columns: auto 1fr auto;
    gap: 0.75rem;
    padding: 0.875rem 1rem;
  }

  .step-chevron {
    display: none;
  }

  .step-title {
    font-size: 1rem;
  }

  .step-body {
    padding: 0.25rem 1rem 1.25rem;
  }

  .switch-row {
    gap: 1rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .progress-fill,
  .reveal-enter-active,
  .step-chevron,
  .switch,
  .switch-knob {
    transition: none;
  }

  .is-spinning {
    animation-duration: 2s;
  }
}
</style>
