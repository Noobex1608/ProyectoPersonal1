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
              <NameStep v-if="step.id === 'name'" />

              <!-- 2. Telegram -->
              <TelegramIntegration v-else-if="step.id === 'telegram'" v-model:telegram-id="telegramId" />

              <!-- 3. Moodle -->
              <MoodleStep v-else-if="step.id === 'moodle'" />

              <!-- 4. Avisos -->
              <AlertsStep
                v-else-if="step.id === 'alerts'"
                :telegram-linked="telegramId !== null"
                :weekly-budget="weeklyBudget"
                @link-telegram="openStep = 'telegram'"
              />
            </div>
          </Transition>
        </li>
      </ol>

      <!-- Instalar la app (solo en móvil): botón donde el navegador lo permite, si no, los pasos -->
      <section v-if="installMode" class="install" aria-labelledby="install-title">
        <DevicePhoneMobileIcon class="install-icon" aria-hidden="true" />
        <div class="install-text">
          <h2 id="install-title" class="install-title">Instala Apunta</h2>
          <p v-if="installMode === 'prompt'" class="install-lead">
            Ábrela desde su icono, como cualquier app, y úsala también sin conexión.
          </p>
          <p v-else-if="installMode === 'ios'" class="install-lead">
            En Safari, toca <ArrowUpOnSquareIcon class="inline-icon" aria-label="Compartir" /> y luego
            <strong>Añadir a pantalla de inicio</strong>.
          </p>
          <p v-else-if="installMode === 'samsung'" class="install-lead">
            Toca <ArrowDownTrayIcon class="inline-icon" aria-label="Instalar" /> en la barra de direcciones, o el menú
            y luego <strong>Añadir página a → Pantalla de inicio</strong>.
          </p>
          <p v-else-if="installMode === 'brave-android'" class="install-lead">
            Brave solo la añade como acceso directo en el inicio. Para tenerla como app (en el menú de
            aplicaciones y en «Compartir»), ábrela en <strong>Chrome</strong> o <strong>Samsung Internet</strong>
            e instálala desde allí.
          </p>
          <p v-else-if="installMode === 'firefox-android'" class="install-lead">
            Abre el menú <strong>⋮</strong> y toca <strong>Instalar</strong>.
          </p>
          <p v-else class="install-lead">
            Abre el menú <strong>⋮</strong> del navegador y toca <strong>Instalar aplicación</strong> o
            <strong>Añadir a pantalla de inicio</strong>. Si ya la tienes instalada, ábrela desde su icono.
          </p>
        </div>
        <button v-if="installMode === 'prompt'" type="button" class="btn btn-primary" @click="installApp">
          <ArrowDownTrayIcon class="btn-icon" aria-hidden="true" />
          Instalar
        </button>
      </section>

      <AndroidAppCard />
      <AppearanceCard />
      <CalendarFeedCard />
      <SecurityCard />

      <!-- Tus datos: descarga en CSV (también lo pide la protección de datos) -->
      <section class="data" aria-labelledby="data-title">
        <h2 id="data-title" class="data-title">Tus datos</h2>
        <p class="data-lead">Descarga tus tareas y tus gastos para abrirlos en Excel o Google Sheets.</p>
        <div class="data-actions">
          <button type="button" class="btn btn-secondary" :disabled="exportBusy !== null || offline" @click="downloadTodos">
            <ArrowDownTrayIcon class="btn-icon" aria-hidden="true" />
            {{ exportBusy === 'todos' ? 'Preparando…' : 'Tareas (CSV)' }}
          </button>
          <button type="button" class="btn btn-secondary" :disabled="exportBusy !== null || offline" @click="downloadExpenses">
            <ArrowDownTrayIcon class="btn-icon" aria-hidden="true" />
            {{ exportBusy === 'expenses' ? 'Preparando…' : 'Gastos (CSV)' }}
          </button>
        </div>
        <p v-if="offline" class="data-note">Necesitas conexión para descargar tus datos.</p>
      </section>

      <footer class="account">
        <span class="account-since">
          <template v-if="memberSince">Cuenta creada en {{ memberSince }}<br /></template>
          <span class="app-version">Versión {{ appVersion }}</span>
        </span>
        <button v-if="!showDelete" type="button" class="btn-text is-danger" @click="showDelete = true">Eliminar cuenta</button>
      </footer>
      <form
        v-if="showDelete"
        class="confirm delete"
        aria-labelledby="delete-title"
        aria-describedby="delete-text"
        @submit.prevent="confirmDeleteAccount"
      >
        <p id="delete-title" class="confirm-title">¿Eliminar tu cuenta?</p>
        <p id="delete-text" class="confirm-text">
          Se borrarán para siempre tus tareas, gastos, exámenes y PDFs, y se desvincularán Telegram y Moodle.
          No se puede deshacer. Si quieres conservar algo, descarga antes <a href="#data-title">tus datos</a>.
        </p>
        <div class="field delete-field">
          <label for="delete-confirm">Escribe tu correo para confirmar</label>
          <input
            id="delete-confirm"
            ref="deleteInput"
            v-model="deleteConfirm"
            type="email"
            autocomplete="off"
            :placeholder="authStore.user?.email ?? ''"
            :disabled="deleting"
          />
        </div>
        <p v-if="offline" class="confirm-text">Necesitas conexión para eliminar la cuenta.</p>
        <div class="confirm-actions">
          <button type="submit" class="btn btn-danger" :disabled="!deleteMatches || deleting || offline">
            {{ deleting ? 'Eliminando…' : 'Eliminar mi cuenta' }}
          </button>
          <button type="button" class="btn btn-secondary" :disabled="deleting" @click="cancelDelete">Cancelar</button>
        </div>
      </form>
    </main>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { useDataExport } from '../composables/useDataExport'
import { isNetworkError } from '../utils/networkError'
import {
  ArrowDownTrayIcon,
  ArrowUpOnSquareIcon,
  CheckIcon,
  ChevronDownIcon,
  DevicePhoneMobileIcon
} from '@heroicons/vue/24/outline'
import { useAppInstall } from '../composables/useAppInstall'
import { useAuthStore } from '../stores/auth'
import { useToast } from '../composables/useToast'
import { useMoodleSync } from '../composables/useMoodleSync'
import { supabase } from '../lib/supabase'
import { formatMoney } from '../utils/expenses'
import { urlHost } from '../utils/text'
import { readPendingTelegramLink, clearPendingTelegramLink } from '../utils/telegramLinkResume'
import NavBar from '../components/NavBar.vue'
import AndroidAppCard from '../components/profile/AndroidAppCard.vue'
import AppearanceCard from '../components/profile/AppearanceCard.vue'
import CalendarFeedCard from '../components/profile/CalendarFeedCard.vue'
import SecurityCard from '../components/profile/SecurityCard.vue'
import { usePushNotifications } from '../composables/usePushNotifications'
import TelegramIntegration from '../components/TelegramIntegration.vue'
import NameStep from '../components/profile/NameStep.vue'
import MoodleStep from '../components/profile/MoodleStep.vue'
import AlertsStep from '../components/profile/AlertsStep.vue'

type StepId = 'name' | 'telegram' | 'moodle' | 'alerts'
type StepState = 'done' | 'next' | 'pending'

const authStore = useAuthStore()
const { success, error: showError } = useToast()
const router = useRouter()

const { mode: installMode, install } = useAppInstall()
const appVersion = __APP_VERSION__

async function installApp() {
  if (await install()) success('Apunta se está instalando')
}

// Solo para el resumen del paso: la conexión se gestiona en MoodleStep
const { moodleUrl, isMoodleConfigured } = useMoodleSync()

const profile = computed(() => authStore.profile)

const telegramId = ref<number | null>(null)
const showDelete = ref(false)
const deleteInput = ref<HTMLInputElement | null>(null)
const deleteConfirm = ref('')
const deleting = ref(false)
const deleteMatches = computed(
  () => !!authStore.user?.email && deleteConfirm.value.trim().toLowerCase() === authStore.user.email.toLowerCase()
)

function cancelDelete() {
  showDelete.value = false
  deleteConfirm.value = ''
}

async function confirmDeleteAccount() {
  if (!deleteMatches.value || deleting.value) return
  deleting.value = true
  try {
    await authStore.deleteAccount()
    success('Tu cuenta y tus datos se eliminaron')
    await router.replace('/login')
  } catch (err) {
    console.error('Error eliminando la cuenta:', err)
    showError(isNetworkError(err) ? 'Sin conexión: la cuenta no se eliminó.' : 'No se pudo eliminar la cuenta. Inténtalo de nuevo más tarde.')
  } finally {
    deleting.value = false
  }
}

// ── Tus datos ──
const { busy: exportBusy, exportTodos, exportExpenses } = useDataExport()
const offline = ref(typeof navigator !== 'undefined' && !navigator.onLine)
const updateOnline = () => (offline.value = !navigator.onLine)
onMounted(() => {
  window.addEventListener('online', updateOnline)
  window.addEventListener('offline', updateOnline)
})
onBeforeUnmount(() => {
  window.removeEventListener('online', updateOnline)
  window.removeEventListener('offline', updateOnline)
})

async function downloadTodos() {
  try {
    const n = await exportTodos()
    success(n === 1 ? 'Descargaste 1 tarea' : `Descargaste ${n} tareas`)
  } catch (err) {
    console.error('Error exportando tareas:', err)
    showError('No se pudieron descargar las tareas.')
  }
}

async function downloadExpenses() {
  try {
    const n = await exportExpenses()
    success(n === 1 ? 'Descargaste 1 gasto' : `Descargaste ${n} gastos`)
  } catch (err) {
    console.error('Error exportando gastos:', err)
    showError('No se pudieron descargar los gastos.')
  }
}
const openStep = ref<StepId | null>(null)

const alertsOn = computed(() => !!profile.value?.notification_enabled)
const push = usePushNotifications()
/** Hay al menos un camino para que lleguen los avisos */
const alertsReach = computed(() => telegramId.value !== null || push.isOn.value)
const weeklyBudget = computed(() => {
  const value = profile.value?.weekly_budget
  return value === null || value === undefined ? null : Number(value)
})

const firstName = computed(() => (profile.value?.full_name ?? '').trim().split(/\s+/)[0] ?? '')

const moodleHost = computed(() => urlHost(moodleUrl.value))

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
      done: alertsOn.value && alertsReach.value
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
  if (!alertsReach.value) return ['Activados; actívalos en este dispositivo o vincula Telegram', ...budget]
  const where = [push.isOn.value ? 'aquí' : '', telegramId.value !== null ? 'por Telegram' : ''].filter(Boolean).join(' y ')
  return [`Urgentes con 72 h de margen, ${where}`, ...budget]
}

const pillText: Record<StepState, string> = { done: 'Hecho', next: 'Siguiente', pending: 'Pendiente' }

const doneCount = computed(() => steps.value.filter(s => s.state === 'done').length)

const greeting = computed(() => (firstName.value ? `Hola, ${firstName.value}` : 'Tu perfil'))

const leadText = computed(() => {
  const pending: StepId[] = steps.value.filter(s => s.state !== 'done').map(s => s.id)
  // Con los avisos activados y Telegram pendiente, no se nombra dos veces
  const missing = pending.filter(id => !(id === 'alerts' && alertsOn.value && pending.includes('telegram')))
  if (missing.length === 0) return 'Todo listo: tus entregas llegan de Moodle y Apunta te avisa a tiempo.'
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

onMounted(async () => {
  if (authStore.user) {
    const { data } = await supabase
      .from('profiles')
      .select('telegram_id')
      .eq('id', authStore.user.id)
      .single()
    telegramId.value = data?.telegram_id == null ? null : Number(data.telegram_id)
  }
  await push.refresh()
  // De vuelta de Telegram a medio vincular: se reabre ese paso con su código
  if (authStore.user) {
    if (telegramId.value !== null) clearPendingTelegramLink(authStore.user.id)
    else if (readPendingTelegramLink(authStore.user.id)) openStep.value ??= 'telegram'
  }
  // Abre el siguiente paso, salvo que la persona ya haya abierto otro mientras cargaba
  openStep.value ??= steps.value.find(s => s.state === 'next')?.id ?? null
})

// Al vincular Telegram, la vista pasa sola al siguiente paso pendiente
watch(telegramId, (value, previous) => {
  if (previous === null && value !== null && openStep.value === 'telegram') {
    success('Telegram vinculado')
    openStep.value = steps.value.find(s => s.state === 'next')?.id ?? null
  }
})

watch(showDelete, async (open) => {
  if (open) {
    await nextTick()
    deleteInput.value?.focus()
  }
})

function toggleStep(id: StepId) {
  openStep.value = openStep.value === id ? null : id
}

</script>
<style scoped src="../components/profile/profile-ui.css"></style>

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
  background: var(--color-accent-strong);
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
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(26, 28, 29, 0.08);
  transition: border-color var(--transition-fast), box-shadow var(--transition-fast);
}

.step.is-open {
  border-color: var(--color-accent-tint);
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
  color: var(--color-accent-ink);
}

.step-head:focus-visible {
  outline: 2px solid var(--color-accent);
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
  background: var(--color-accent-strong);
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
  background: var(--color-accent-wash);
  color: var(--color-accent-ink);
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

/* Instalar la app */
.install {
  display: flex;
  align-items: center;
  gap: 0.875rem;
  margin-top: 1.5rem;
  padding: 1rem 1.25rem;
  background: var(--color-accent-wash);
  border: 1px solid var(--color-accent-tint);
  border-radius: 12px;
}

.install-icon {
  flex-shrink: 0;
  width: 1.75rem;
  height: 1.75rem;
  color: var(--color-accent-ink);
}

.install-text {
  flex: 1;
  min-width: 0;
}

.install-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
  color: var(--color-gray-900);
}

.install-lead {
  margin: 0.125rem 0 0;
  font-size: 0.875rem;
  line-height: 1.45;
  color: var(--color-gray-700);
}

.inline-icon {
  display: inline-block;
  width: 1.05em;
  height: 1.05em;
  vertical-align: -0.15em;
}

/* Tus datos */
.data {
  margin-top: 1.5rem;
  padding: 1rem 1.25rem;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: 12px;
}

.data-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
}

.data-lead,
.data-note {
  margin: 0.125rem 0 0.875rem;
  font-size: 0.875rem;
  color: var(--color-gray-600);
}

.data-note {
  margin: 0.625rem 0 0;
}

.data-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.delete-field {
  max-width: 24rem;
  margin-bottom: 0.875rem;
}

.confirm-text a {
  color: inherit;
  font-weight: 600;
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

.app-version {
  font-size: 0.75rem;
  color: var(--color-gray-500);
  font-variant-numeric: tabular-nums;
}

.account-since {
  font-size: 0.875rem;
  color: var(--color-gray-600);
}

.delete {
  margin-top: 1rem;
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
}

@media (prefers-reduced-motion: reduce) {
  .progress-fill,
  .reveal-enter-active,
  .step-chevron {
    transition: none;
  }
}
</style>
