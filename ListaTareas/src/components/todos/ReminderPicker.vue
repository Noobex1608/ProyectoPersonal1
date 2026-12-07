<template>
  <fieldset class="reminders">
    <legend class="reminders-legend">
      <BellAlertIcon class="legend-icon" aria-hidden="true" />
      Recordarme
    </legend>

    <div class="preset-list" role="group" aria-label="Antes de la fecha límite">
      <button
        v-for="preset in REMINDER_PRESETS"
        :key="preset.before"
        type="button"
        class="preset"
        :aria-pressed="hasPreset(preset.before)"
        :disabled="!dueDate || (!hasPreset(preset.before) && full)"
        :title="presetTitle(preset.before)"
        @click="togglePreset(preset.before)"
      >
        <CheckIcon v-if="hasPreset(preset.before)" class="preset-check" aria-hidden="true" />
        {{ preset.label }}
      </button>
    </div>
    <p v-if="!dueDate" class="help">Pon una fecha límite para que te avise antes de la entrega, o elige una hora exacta.</p>

    <ul v-if="exact.length" class="exact-list" aria-label="A una hora exacta">
      <li v-for="reminder in exact" :key="reminder.at" class="exact" :class="{ 'is-past': isPast(reminder) }">
        <ClockIcon class="exact-icon" aria-hidden="true" />
        <span>{{ reminderLabel(reminder) }}</span>
        <button type="button" class="exact-remove" :aria-label="`Quitar el recordatorio del ${reminderLabel(reminder)}`" @click="remove(reminder)">
          <XMarkIcon aria-hidden="true" />
        </button>
      </li>
    </ul>

    <div v-if="addingExact" class="exact-add">
      <label class="sr-only" for="reminder-at">Fecha y hora del recordatorio</label>
      <input id="reminder-at" ref="exactInput" v-model="exactValue" type="datetime-local" :min="minLocal" />
      <button type="button" class="btn-small btn-small--primary" :disabled="!exactValid" @click="addExact">Añadir</button>
      <button type="button" class="btn-small" @click="cancelExact">Cancelar</button>
    </div>
    <button v-else-if="!full" type="button" class="btn-link" @click="startExact">
      <PlusIcon class="btn-link-icon" aria-hidden="true" />
      A una hora exacta
    </button>
    <p v-if="full" class="help">Como mucho {{ MAX_REMINDERS }} recordatorios por tarea.</p>

    <p v-if="silentCount" class="note is-warning">
      <ExclamationTriangleIcon class="note-icon" aria-hidden="true" />
      <span>{{ silentCount === 1 ? 'Un recordatorio ya no sonará' : `${silentCount} recordatorios ya no sonarán` }}: su hora ya pasó{{ dueDate ? '' : ' o falta la fecha límite' }}.</span>
    </p>

    <p v-if="modelValue.length && deviceNote" class="note is-info">
      <InformationCircleIcon class="note-icon" aria-hidden="true" />
      <span>{{ deviceNote }}</span>
      <button v-if="push.state.value === 'off'" type="button" class="btn-link" :disabled="push.busy.value" @click="enablePush">
        {{ push.busy.value ? 'Un momento…' : 'Activar' }}
      </button>
    </p>
    <p v-if="pushError" class="note is-error" role="alert">
      <InformationCircleIcon class="note-icon" aria-hidden="true" />
      <span>{{ pushError }}</span>
    </p>
  </fieldset>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import {
  BellAlertIcon,
  CheckIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  PlusIcon,
  XMarkIcon
} from '@heroicons/vue/24/outline'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { usePushNotifications } from '@/composables/usePushNotifications'
import { useAuthStore } from '@/stores/auth'
import {
  MAX_REMINDERS,
  REMINDER_PRESETS,
  addReminder,
  isRelative,
  reminderLabel,
  reminderTime,
  sameReminder,
  silentReminders,
  type TodoReminder
} from '@/utils/reminders'

/** «Recordarme» del formulario de tarea: cuándo avisar por notificación push (y Telegram). */
const props = defineProps<{
  modelValue: TodoReminder[]
  /** Fecha límite en ISO, o null */
  dueDate: string | null
}>()

const emit = defineEmits<{ 'update:modelValue': [value: TodoReminder[]] }>()

const push = usePushNotifications()
const authStore = useAuthStore()
const pushError = ref('')

onMounted(() => push.refresh())

const full = computed(() => props.modelValue.length >= MAX_REMINDERS)
const exact = computed(() =>
  props.modelValue
    .filter((r): r is { at: string } => !isRelative(r))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
)
const silentCount = computed(() => silentReminders(props.modelValue, props.dueDate).length)

function hasPreset(before: number) {
  return props.modelValue.some(r => sameReminder(r, { before }))
}

function presetTitle(before: number) {
  const at = reminderTime({ before }, props.dueDate)
  return at ? format(at, "EEEE d 'de' MMMM, HH:mm", { locale: es }) : undefined
}

function togglePreset(before: number) {
  emit(
    'update:modelValue',
    hasPreset(before) ? props.modelValue.filter(r => !sameReminder(r, { before })) : addReminder(props.modelValue, { before })
  )
}

function remove(reminder: TodoReminder) {
  emit('update:modelValue', props.modelValue.filter(r => !sameReminder(r, reminder)))
}

function isPast(reminder: TodoReminder) {
  const at = reminderTime(reminder, props.dueDate)
  return !at || at.getTime() <= Date.now()
}

// ── Hora exacta ──

const addingExact = ref(false)
const exactValue = ref('')
const exactInput = ref<HTMLInputElement | null>(null)
const minLocal = computed(() => format(new Date(), "yyyy-MM-dd'T'HH:mm"))
const exactValid = computed(() => !!exactValue.value && Date.parse(exactValue.value) > Date.now())

function startExact() {
  // Propone una hora antes de la entrega, o mañana a las 9:00
  const due = props.dueDate ? new Date(props.dueDate) : null
  const suggestion = due && due.getTime() - 3_600_000 > Date.now() ? new Date(due.getTime() - 3_600_000) : tomorrowAtNine()
  exactValue.value = format(suggestion, "yyyy-MM-dd'T'HH:mm")
  addingExact.value = true
  void nextTick(() => exactInput.value?.focus())
}

function tomorrowAtNine() {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  d.setHours(9, 0, 0, 0)
  return d
}

function addExact() {
  if (!exactValid.value) return
  // datetime-local es hora del dispositivo: new Date la interpreta así
  emit('update:modelValue', addReminder(props.modelValue, { at: new Date(exactValue.value).toISOString() }))
  cancelExact()
}

function cancelExact() {
  addingExact.value = false
  exactValue.value = ''
}

// ── ¿Llegará a algún sitio? ──

const telegramLinked = computed(() => authStore.profile?.telegram_id != null)

const deviceNote = computed(() => {
  const tail = telegramLinked.value ? ' Por ahora te llegarán solo por Telegram.' : ''
  switch (push.state.value) {
    case 'off':
      return `Activa las notificaciones en este dispositivo para recibirlos aquí.${tail}`
    case 'denied':
      return `Bloqueaste las notificaciones de Apunta: permítelas en los ajustes del navegador.${tail}`
    case 'ios-install':
      return `En iPhone y iPad, instala la app en la pantalla de inicio y ábrela desde ahí para recibirlos.${tail}`
    case 'unsupported':
      return telegramLinked.value
        ? 'Este navegador no admite notificaciones: te llegarán por Telegram.'
        : 'Este navegador no admite notificaciones. Vincula Telegram en tu perfil para recibirlos.'
    default:
      return ''
  }
})

async function enablePush() {
  pushError.value = ''
  pushError.value = (await push.enable()) ?? ''
}
</script>

<style scoped>
.reminders {
  border: 0;
  margin: 0 0 1.5rem;
  padding: 0;
  min-width: 0;
}

.reminders-legend {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0;
  margin-bottom: 0.5rem;
  font-weight: 500;
  color: var(--color-gray-700);
}

.legend-icon {
  width: 1.125rem;
  height: 1.125rem;
}

.preset-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.preset {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  min-height: 2.25rem;
  padding: 0.375rem 0.75rem;
  border: 1px solid var(--color-gray-300);
  border-radius: 9999px;
  background: var(--color-surface);
  color: var(--color-gray-700);
  font: inherit;
  font-size: 0.875rem;
  cursor: pointer;
  transition: background-color 0.15s, border-color 0.15s, color 0.15s;
}

.preset:hover:not(:disabled) {
  border-color: var(--color-accent);
}

.preset[aria-pressed='true'] {
  background: var(--color-accent-wash);
  border-color: var(--color-accent);
  color: var(--color-accent-ink);
  font-weight: 500;
}

.preset:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.preset:focus-visible,
.exact-remove:focus-visible,
.btn-link:focus-visible,
.btn-small:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.preset-check {
  width: 0.875rem;
  height: 0.875rem;
}

.exact-list {
  list-style: none;
  margin: 0.75rem 0 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.exact {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.25rem 0.375rem 0.25rem 0.75rem;
  border-radius: 9999px;
  background: var(--color-accent-wash);
  color: var(--color-accent-ink);
  font-size: 0.875rem;
}

.exact.is-past {
  background: var(--color-surface-muted);
  color: var(--color-gray-500);
  text-decoration: line-through;
}

.exact-icon {
  width: 0.875rem;
  height: 0.875rem;
}

.exact-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.75rem;
  height: 1.75rem;
  border: 0;
  border-radius: 9999px;
  background: none;
  color: inherit;
  cursor: pointer;
}

.exact-remove:hover {
  background: color-mix(in srgb, currentColor 12%, transparent);
}

.exact-remove svg {
  width: 0.875rem;
  height: 0.875rem;
}

.exact-add {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.75rem;
}

.exact-add input {
  flex: 1 1 9rem;
  min-width: 0;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--color-gray-300);
  border-radius: 6px;
  font: inherit;
}

.exact-add input:focus {
  outline: none;
  border-color: var(--color-accent);
  box-shadow: 0 0 0 3px var(--color-accent-wash);
}

.btn-small {
  padding: 0.5rem 0.875rem;
  border: 0;
  border-radius: 6px;
  background: var(--color-surface-muted);
  color: var(--color-gray-700);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
}

.btn-small--primary {
  background: var(--color-primary-strong);
  color: white;
}

.btn-small:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-link {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin-top: 0.75rem;
  padding: 0.25rem 0;
  border: 0;
  background: none;
  color: var(--color-accent-ink);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
}

.btn-link:hover:not(:disabled) {
  text-decoration: underline;
}

.btn-link-icon {
  width: 1rem;
  height: 1rem;
}

.help {
  margin: 0.5rem 0 0;
  font-size: 0.8125rem;
  color: var(--color-gray-500);
}

.note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem 0.5rem;
  margin: 0.75rem 0 0;
  padding: 0.625rem 0.75rem;
  border-radius: 6px;
  font-size: 0.8125rem;
}

.note .btn-link {
  margin: 0;
}

.note-icon {
  width: 1rem;
  height: 1rem;
  flex-shrink: 0;
}

.note span {
  flex: 1 1 12rem;
}

.note.is-info {
  background: var(--color-accent-wash);
  color: var(--color-accent-ink);
}

.note.is-warning {
  background: var(--color-amber-wash);
  color: var(--color-amber-ink);
}

.note.is-error {
  background: var(--color-error-wash);
  color: var(--color-error-ink);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
