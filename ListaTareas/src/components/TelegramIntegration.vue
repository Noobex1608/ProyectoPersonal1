<template>
  <div class="telegram">
    <template v-if="!linked">
      <div class="ways">
        <section class="way" aria-labelledby="tg-way-direct">
          <h4 id="tg-way-direct" class="way-title">Desde este dispositivo</h4>
          <p class="way-text">Abre el bot con tu enlace y pulsa <strong>Iniciar</strong>. La cuenta se vincula sola.</p>
          <button type="button" class="btn btn-primary" :disabled="busy" @click="openDeepLink">
            <ArrowTopRightOnSquareIcon class="btn-icon" aria-hidden="true" />
            Abrir Telegram
          </button>
        </section>

        <section class="way" aria-labelledby="tg-way-code">
          <h4 id="tg-way-code" class="way-title">Con un código</h4>
          <template v-if="!activeCode">
            <p class="way-text">Si Telegram está en otro dispositivo, genera un código de un solo uso.</p>
            <button type="button" class="btn btn-secondary" :disabled="busy" @click="generateLinkCode">
              {{ generatingCode ? 'Generando…' : 'Generar código' }}
            </button>
          </template>
          <template v-else>
            <div class="code-row">
              <span class="code" :aria-label="`Código ${activeCode.split('').join(' ')}`">
                {{ activeCode.slice(0, 3) }}&thinsp;{{ activeCode.slice(3) }}
              </span>
              <button type="button" class="btn-text" @click="copyCode">
                <CheckIcon v-if="copied" class="btn-icon" aria-hidden="true" />
                <ClipboardDocumentIcon v-else class="btn-icon" aria-hidden="true" />
                {{ copied ? 'Copiado' : 'Copiar' }}
              </button>
            </div>
            <ol class="code-steps">
              <li>Busca <strong>@{{ TELEGRAM_BOT_USERNAME }}</strong> en Telegram</li>
              <li>Envía <code>/link {{ activeCode }}</code></li>
            </ol>
            <div class="check-row">
              <button type="button" class="btn btn-secondary" :disabled="checkingStatus" @click="checkLinkStatus">
                {{ checkingStatus ? 'Comprobando…' : 'Ya lo envié' }}
              </button>
              <span class="expiry">Caduca en {{ countdown }}</span>
            </div>
          </template>
        </section>
      </div>

      <p v-if="waiting" class="note" role="status">
        <span class="spinner" aria-hidden="true"></span>
        Esperando a que confirmes en Telegram…
      </p>
      <p v-if="message" class="note" :class="`is-${message.tone}`" role="status">
        <ExclamationTriangleIcon v-if="message.tone === 'error'" class="note-icon" aria-hidden="true" />
        <InformationCircleIcon v-else class="note-icon" aria-hidden="true" />
        {{ message.text }}
      </p>
    </template>

    <template v-else>
      <p class="way-text">
        Escribe o manda un audio al bot y se crea la tarea aquí, con su fecha. También puedes mandarle
        una foto de la pizarra, un ticket o un PDF de apuntes.
      </p>
      <ul class="commands">
        <li><code>/hoy</code> lo que vence hoy y lo atrasado</li>
        <li><code>/semana</code> los próximos 7 días</li>
        <li><code>/gastos</code> lo gastado esta semana</li>
        <li><code>/quiz</code> preguntas del último PDF</li>
      </ul>

      <div v-if="!confirmingUnlink" class="linked-foot">
        <button type="button" class="btn-text is-danger" @click="confirmingUnlink = true">Desvincular Telegram</button>
      </div>
      <div v-else class="confirm" role="alertdialog" aria-labelledby="tg-unlink-title" aria-describedby="tg-unlink-text">
        <p id="tg-unlink-title" class="confirm-title">¿Desvincular Telegram?</p>
        <p id="tg-unlink-text" class="confirm-text">Dejarás de recibir avisos y el bot no podrá crear tareas en tu cuenta hasta que vuelvas a vincularlo.</p>
        <div class="confirm-actions">
          <button ref="unlinkCancel" type="button" class="btn btn-secondary" @click="confirmingUnlink = false">Cancelar</button>
          <button type="button" class="btn btn-danger" :disabled="unlinking" @click="unlinkTelegramAccount">
            {{ unlinking ? 'Desvinculando…' : 'Desvincular' }}
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onUnmounted } from 'vue'
import {
  ArrowTopRightOnSquareIcon,
  ClipboardDocumentIcon,
  CheckIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon
} from '@heroicons/vue/24/outline'
import { useAuthStore } from '@/stores/auth'
import { supabase } from '@/lib/supabase'
import {
  savePendingTelegramLink,
  readPendingTelegramLink,
  clearPendingTelegramLink
} from '@/utils/telegramLinkResume'

const props = defineProps<{ telegramId: number | null }>()
const emit = defineEmits<{ 'update:telegramId': [value: number | null] }>()

const authStore = useAuthStore()

const TELEGRAM_BOT_USERNAME = import.meta.env.VITE_TELEGRAM_BOT_USERNAME || 'tu_bot_username'
const CODE_TTL_MS = 10 * 60 * 1000
const POLL_EVERY_MS = 4000
const POLL_FOR_MS = 2 * 60 * 1000

const linkCode = ref<{ code: string; expiresAt: number } | null>(null)
const generatingCode = ref(false)
const checkingStatus = ref(false)
const copied = ref(false)
const waiting = ref(false)
const message = ref<{ tone: 'info' | 'error'; text: string } | null>(null)
const confirmingUnlink = ref(false)
const unlinking = ref(false)
const unlinkCancel = ref<HTMLButtonElement | null>(null)
const now = ref(Date.now())

const linked = computed(() => props.telegramId !== null)
const busy = computed(() => generatingCode.value)

const activeCode = computed(() =>
  linkCode.value && linkCode.value.expiresAt > now.value ? linkCode.value.code : null
)

const countdown = computed(() => {
  if (!linkCode.value) return ''
  const left = Math.max(0, Math.ceil((linkCode.value.expiresAt - now.value) / 1000))
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
})

// Reloj de la cuenta atrás del código
const clock = window.setInterval(() => { now.value = Date.now() }, 1000)

let pollTimer: number | undefined
let pollUntil = 0

// Vuelta desde Telegram con la app recién abierta: se retoma el código y la espera
const pending = authStore.user && !linked.value ? readPendingTelegramLink(authStore.user.id) : null
if (pending) {
  linkCode.value = pending
  startWaiting()
}

// Vuelta desde Telegram sin que la app se cerrara: los temporizadores en segundo
// plano van lentos o la espera ya terminó, así que se comprueba al momento
function onVisible() {
  if (document.visibilityState !== 'visible' || linked.value || !activeCode.value) return
  now.value = Date.now()
  void fetchTelegramId()
  startWaiting()
}
document.addEventListener('visibilitychange', onVisible)

onUnmounted(() => {
  window.clearInterval(clock)
  document.removeEventListener('visibilitychange', onVisible)
  stopWaiting()
})

// Vinculado (aquí o desde otra pestaña): ya no hay nada que retomar
watch(linked, (isLinked) => {
  if (isLinked && authStore.user) clearPendingTelegramLink(authStore.user.id)
})

watch(confirmingUnlink, async (open) => {
  if (open) {
    await nextTick()
    unlinkCancel.value?.focus()
  }
})

async function fetchTelegramId(): Promise<number | null> {
  if (!authStore.user) return null
  const { data, error } = await supabase
    .from('profiles')
    .select('telegram_id')
    .eq('id', authStore.user.id)
    .single()
  if (error || !data) return props.telegramId
  const id = data.telegram_id === null ? null : Number(data.telegram_id)
  if (id !== props.telegramId) emit('update:telegramId', id)
  return id
}

/** Comprueba cada pocos segundos si el bot ya vinculó la cuenta, durante un rato. */
function startWaiting() {
  stopWaiting()
  waiting.value = true
  pollUntil = Date.now() + POLL_FOR_MS
  pollTimer = window.setInterval(async () => {
    const id = await fetchTelegramId()
    if (id !== null || Date.now() > pollUntil) stopWaiting()
  }, POLL_EVERY_MS)
}

function stopWaiting() {
  if (pollTimer !== undefined) window.clearInterval(pollTimer)
  pollTimer = undefined
  waiting.value = false
}

/** Crea un código de 6 dígitos válido 10 minutos y lo guarda en Supabase. */
async function createLinkCode(): Promise<string | null> {
  if (!authStore.user) return null

  // Aleatoriedad criptográfica (Math.random es predecible)
  const random = new Uint32Array(1)
  crypto.getRandomValues(random)
  const code = (100000 + (random[0]! % 900000)).toString()
  const expiresAt = Date.now() + CODE_TTL_MS

  const { error } = await supabase
    .from('telegram_link_codes')
    .insert({
      user_id: authStore.user.id,
      code,
      expires_at: new Date(expiresAt).toISOString()
    })

  if (error) {
    console.error('Error generando código:', error)
    message.value = { tone: 'error', text: 'No se pudo generar el código. Inténtalo de nuevo en unos segundos.' }
    return null
  }

  linkCode.value = { code, expiresAt }
  savePendingTelegramLink(authStore.user.id, linkCode.value)
  now.value = Date.now()
  return code
}

async function openDeepLink() {
  message.value = null
  // El deep link lleva un código temporal de un solo uso, nunca el ID del usuario:
  // con el ID, cualquiera que lo conociera podría vincular su Telegram a esta cuenta.
  const code = activeCode.value ?? await createLinkCode()
  if (!code) return

  window.open(`https://t.me/${TELEGRAM_BOT_USERNAME}?start=${code}`, '_blank', 'noopener')
  startWaiting()
}

async function generateLinkCode() {
  message.value = null
  generatingCode.value = true
  try {
    const code = await createLinkCode()
    if (code) startWaiting()
  } finally {
    generatingCode.value = false
  }
}

async function copyCode() {
  if (!activeCode.value) return
  try {
    await navigator.clipboard.writeText(activeCode.value)
    copied.value = true
    window.setTimeout(() => { copied.value = false }, 2000)
  } catch (error) {
    console.error('Error copiando:', error)
    message.value = { tone: 'error', text: 'No se pudo copiar. Escribe el código a mano.' }
  }
}

async function checkLinkStatus() {
  checkingStatus.value = true
  message.value = null
  try {
    const id = await fetchTelegramId()
    if (id === null) {
      message.value = {
        tone: 'info',
        text: `Todavía no aparece. Comprueba que enviaste /link ${activeCode.value ?? ''} a @${TELEGRAM_BOT_USERNAME}.`
      }
    }
  } finally {
    checkingStatus.value = false
  }
}

async function unlinkTelegramAccount() {
  if (!authStore.user) return
  unlinking.value = true
  try {
    const { error } = await supabase
      .from('profiles')
      .update({ telegram_id: null })
      .eq('id', authStore.user.id)
    if (error) {
      message.value = { tone: 'error', text: 'No se pudo desvincular. Inténtalo de nuevo.' }
      return
    }
    linkCode.value = null
    confirmingUnlink.value = false
    emit('update:telegramId', null)
  } finally {
    unlinking.value = false
  }
}
</script>

<style scoped>
.ways {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
  gap: 1.5rem 2rem;
}

.way {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.5rem;
}

.way-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
}

.way-text {
  margin: 0;
  max-width: 62ch;
  font-size: 0.875rem;
  line-height: 1.55;
  color: var(--color-gray-600);
}

.way .btn {
  margin-top: 0.25rem;
}

.code-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.code {
  padding: 0.375rem 0.875rem;
  border: 1px solid var(--color-line);
  border-radius: 8px;
  background: var(--color-gray-50);
  font-size: 1.5rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.08em;
  color: var(--color-gray-900);
}

.code-steps {
  margin: 0.25rem 0 0;
  padding-left: 1.25rem;
  list-style: decimal;
  font-size: 0.875rem;
  line-height: 1.7;
  color: var(--color-gray-600);
}

.code-steps strong {
  color: var(--color-gray-900);
}

code {
  padding: 0.125rem 0.375rem;
  border-radius: 6px;
  background: var(--color-surface-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.875rem;
  color: var(--color-gray-900);
}

.check-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.875rem;
  margin-top: 0.25rem;
}

.check-row .btn {
  margin-top: 0;
}

.expiry {
  margin: 0;
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  color: var(--color-gray-500);
}

.note {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 1.25rem 0 0;
  padding: 0.625rem 0.875rem;
  border-radius: 8px;
  background: var(--color-surface-muted);
  font-size: 0.875rem;
  color: var(--color-gray-700);
}

.note.is-info {
  background: var(--color-accent-wash);
  color: var(--color-accent-ink);
}

.note.is-error {
  background: var(--color-error-wash);
  color: var(--color-error-ink);
}

.note-icon {
  width: 1.125rem;
  height: 1.125rem;
  flex-shrink: 0;
}

.commands {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
  gap: 0.5rem 1.5rem;
  margin: 1rem 0 0;
  padding: 0;
  font-size: 0.875rem;
  color: var(--color-gray-600);
}

.commands code {
  margin-right: 0.375rem;
}

.linked-foot {
  margin-top: 1.25rem;
}

.confirm {
  max-width: 40rem;
  margin-top: 1.25rem;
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
  font-size: 0.875rem;
  line-height: 1.5;
  color: var(--color-error-ink);
}

.confirm-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

/* Botones: mismo sistema que la vista que lo aloja */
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
  background: var(--color-primary-deep);
}

.btn-secondary {
  background: var(--color-surface);
  border-color: var(--color-gray-300);
  color: var(--color-gray-800);
}

.btn-secondary:hover:not(:disabled) {
  border-color: var(--color-accent-tint);
  background: var(--color-accent-wash);
  color: var(--color-accent-ink);
}

.btn-danger {
  background: var(--color-error-fill);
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
  color: var(--color-accent-ink);
  cursor: pointer;
}

.btn-text:hover {
  background: var(--color-accent-wash);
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

.btn:focus-visible,
.btn-text:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.spinner {
  width: 1rem;
  height: 1rem;
  flex-shrink: 0;
  border: 2px solid var(--color-gray-300);
  border-top-color: var(--color-accent);
  border-radius: 9999px;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .spinner { animation-duration: 2s; }
}
</style>
