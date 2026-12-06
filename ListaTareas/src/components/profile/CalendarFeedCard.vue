<template>
  <section class="card" aria-labelledby="calendar-title">
    <h2 id="calendar-title" class="card-title">Tus entregas en tu calendario</h2>

    <p v-if="loading" class="card-lead">Cargando…</p>

    <template v-else-if="!urls">
      <p class="card-lead">
        Un enlace privado para suscribirte desde Google Calendar, el calendario del iPhone u Outlook.
        Se mantiene al día solo.
      </p>
      <div class="card-actions">
        <button type="button" class="btn btn-secondary" :disabled="busy || offline" @click="create">
          <CalendarDaysIcon class="btn-icon" aria-hidden="true" />
          {{ busy ? 'Creando…' : 'Crear enlace' }}
        </button>
      </div>
    </template>

    <template v-else>
      <p class="card-lead">
        Tus entregas pendientes aparecen como un aviso de 30 minutos antes de la hora límite.
        Google Calendar puede tardar unas horas en mostrar los cambios.
      </p>
      <div class="card-actions">
        <!-- En el iPhone, lo natural es su propio calendario; Google queda como alternativa -->
        <a v-if="platform === 'ios'" :href="urls.webcal" class="btn btn-primary">
          <CalendarDaysIcon class="btn-icon" aria-hidden="true" />
          Añadir al calendario del iPhone
        </a>
        <a
          :href="urls.google"
          target="_blank"
          rel="noopener"
          class="btn"
          :class="platform === 'ios' ? 'btn-secondary' : 'btn-primary'"
        >
          <CalendarDaysIcon v-if="platform !== 'ios'" class="btn-icon" aria-hidden="true" />
          {{ platform === 'ios' ? 'Google Calendar' : 'Añadir a Google Calendar' }}
        </a>
        <!-- Outlook y Apple en el ordenador; en Android nadie abre los enlaces webcal -->
        <a v-if="platform === 'desktop'" :href="urls.webcal" class="btn btn-secondary">Apple u Outlook</a>
        <button type="button" class="btn btn-secondary" @click="copy">
          <ClipboardDocumentIcon class="btn-icon" aria-hidden="true" />
          {{ copied ? 'Copiado' : 'Copiar enlace' }}
        </button>
      </div>
      <p v-if="platform !== 'desktop'" class="card-note">
        {{ platform === 'ios' ? 'Si prefieres Google Calendar: ' : '' }}Google solo deja suscribirse desde su web de ordenador, así que en el móvil se abre en pequeño:
        amplía y pulsa <strong>Añadir</strong>. Si te resulta incómodo, hazlo desde el ordenador con la
        misma cuenta de Google. Después aparece solo en la app de Google Calendar.
      </p>
      <p class="card-note">
        Quien tenga el enlace ve los títulos de tus entregas. Si lo compartiste sin querer, cámbialo:
        el anterior dejará de funcionar.
      </p>
      <div class="card-actions secondary-actions">
        <button type="button" class="btn-text" :disabled="busy || offline" @click="create">Cambiar por uno nuevo</button>
        <button type="button" class="btn-text is-danger" :disabled="busy || offline" @click="disable">Quitar el enlace</button>
      </div>
    </template>

    <p v-if="errorText" class="card-error" role="alert">{{ errorText }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { CalendarDaysIcon, ClipboardDocumentIcon } from '@heroicons/vue/24/outline'
import { supabase } from '@/lib/supabase'
import { useToast } from '@/composables/useToast'
import { calendarFeedUrls } from '@/utils/calendarFeed'
import { currentPlatform } from '@/utils/device'

/** Tarjeta del perfil: enlace de calendario (.ics) con las entregas. */

const { success } = useToast()

const token = ref<string | null>(null)
const loading = ref(true)
const busy = ref(false)
const copied = ref(false)
const errorText = ref('')
const offline = ref(typeof navigator !== 'undefined' && !navigator.onLine)
const platform = currentPlatform()

const urls = computed(() => (token.value ? calendarFeedUrls(import.meta.env.VITE_SUPABASE_URL ?? '', token.value) : null))

const setOnline = () => (offline.value = false)
const setOffline = () => (offline.value = true)

onMounted(async () => {
  window.addEventListener('online', setOnline)
  window.addEventListener('offline', setOffline)
  try {
    const { data, error } = await supabase.from('calendar_feeds').select('token').maybeSingle()
    if (error) throw error
    token.value = data?.token ?? null
  } catch {
    errorText.value = 'No se pudo cargar el enlace del calendario.'
  } finally {
    loading.value = false
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('online', setOnline)
  window.removeEventListener('offline', setOffline)
})

async function create() {
  const replacing = token.value !== null
  busy.value = true
  errorText.value = ''
  try {
    const { data, error } = await supabase.rpc('rotate_calendar_token')
    if (error) throw error
    token.value = data as string
    copied.value = false
    success(replacing ? 'Enlace cambiado: el anterior ya no funciona' : 'Enlace creado')
  } catch {
    errorText.value = 'No se pudo crear el enlace. Inténtalo de nuevo.'
  } finally {
    busy.value = false
  }
}

async function disable() {
  busy.value = true
  errorText.value = ''
  try {
    const { error } = await supabase.rpc('disable_calendar_feed')
    if (error) throw error
    token.value = null
    success('Enlace quitado: los calendarios suscritos dejarán de actualizarse')
  } catch {
    errorText.value = 'No se pudo quitar el enlace. Inténtalo de nuevo.'
  } finally {
    busy.value = false
  }
}

async function copy() {
  if (!urls.value) return
  try {
    await navigator.clipboard.writeText(urls.value.https)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    errorText.value = 'No se pudo copiar. Mantén pulsado el botón de Google Calendar para copiar el enlace.'
  }
}
</script>

<style scoped src="./profile-ui.css"></style>
<style scoped src="./settings-card.css"></style>

<style scoped>
.secondary-actions {
  margin-top: 0.25rem;
  gap: 0.25rem 1rem;
}
</style>
