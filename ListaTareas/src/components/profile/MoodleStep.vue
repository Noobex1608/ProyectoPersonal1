<template>
  <form v-if="!isMoodleConfigured" class="moodle-form" novalidate @submit.prevent="connect">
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
        v-model.trim="urlInput"
        type="url"
        inputmode="url"
        placeholder="https://campus.tu-universidad.edu/calendar/export_execute.php?…"
      />
    </div>
    <div class="form-actions">
      <button type="submit" class="btn btn-primary" :disabled="!urlInput || syncing">
        {{ syncing ? 'Conectando…' : 'Conectar y traer entregas' }}
      </button>
    </div>
  </form>

  <div v-else class="moodle-on">
    <dl class="facts">
      <div>
        <dt>Calendario</dt>
        <dd class="url" :title="moodleUrl ?? ''">{{ urlHost(moodleUrl) }}</dd>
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

    <div v-if="!confirming" class="form-actions">
      <button type="button" class="btn btn-primary" :disabled="syncing" @click="syncMoodleTasks()">
        <ArrowPathIcon class="btn-icon" :class="{ 'is-spinning': syncing }" aria-hidden="true" />
        {{ syncing ? 'Sincronizando…' : 'Sincronizar ahora' }}
      </button>
      <button type="button" class="btn-text is-danger" :disabled="syncing" @click="confirming = true">
        Desconectar Moodle
      </button>
    </div>
    <div v-else class="confirm" role="alertdialog" aria-labelledby="moodle-off-title" aria-describedby="moodle-off-text">
      <p id="moodle-off-title" class="confirm-title">¿Desconectar Moodle?</p>
      <p id="moodle-off-text" class="confirm-text">Las tareas que ya importaste se quedan; solo dejarán de llegar las nuevas.</p>
      <div class="confirm-actions">
        <button ref="cancelButton" type="button" class="btn btn-secondary" @click="confirming = false">Cancelar</button>
        <button type="button" class="btn btn-danger" @click="disconnect">Desconectar</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ArrowPathIcon, CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/vue/24/outline'
import { useMoodleSync } from '@/composables/useMoodleSync'
import { urlHost } from '@/utils/text'

/** Paso «Conectar Moodle»: guardar el enlace iCal, sincronizar y desconectar. */
const {
  syncing,
  lastSyncDate,
  syncResult,
  moodleUrl,
  isMoodleConfigured,
  saveMoodleUrl,
  removeMoodleConfig,
  syncMoodleTasks
} = useMoodleSync()

const urlInput = ref('')
const confirming = ref(false)
const cancelButton = ref<HTMLButtonElement | null>(null)

const syncSummary = computed(() => {
  const r = syncResult.value
  if (!r) return ''
  if (r.errors.length) return 'La sincronización falló.'
  if (r.added > 0) return `${r.added} ${r.added === 1 ? 'entrega nueva' : 'entregas nuevas'}; ${r.skipped} ya estaban.`
  if (r.skipped > 0) return `Nada nuevo: las ${r.skipped} entregas ya estaban.`
  return 'No había entregas en el calendario.'
})

watch(confirming, async open => {
  if (open) {
    await nextTick()
    cancelButton.value?.focus()
  }
})

async function connect() {
  if (!urlInput.value) return
  const saved = await saveMoodleUrl(urlInput.value)
  if (saved) {
    urlInput.value = ''
    await syncMoodleTasks()
  }
}

async function disconnect() {
  const removed = await removeMoodleConfig()
  if (removed) confirming.value = false
}

function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}
</script>

<style scoped src="./profile-ui.css"></style>

<style scoped>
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
</style>
