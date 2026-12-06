<template>
  <section class="card" aria-labelledby="security-title">
    <h2 id="security-title" class="card-title">Verificación en dos pasos</h2>

    <p v-if="mode === 'loading'" class="card-lead">Cargando…</p>

    <!-- Desactivada -->
    <template v-else-if="mode === 'off'">
      <p class="card-lead">
        Además de la contraseña, al entrar te pediremos un código de una app autenticadora
        (Google Authenticator, Microsoft Authenticator, 1Password…). Así nadie entra solo con tu contraseña.
      </p>
      <div class="card-actions">
        <button type="button" class="btn btn-secondary" :disabled="busy || offline" @click="startEnroll">
          <ShieldCheckIcon class="btn-icon" aria-hidden="true" />
          {{ busy ? 'Preparando…' : 'Activar' }}
        </button>
      </div>
    </template>

    <!-- Activando: QR + código -->
    <form v-else-if="mode === 'enrolling' && enrollment" class="enroll" @submit.prevent="confirmEnroll">
      <ol class="enroll-steps">
        <li>En tu app autenticadora, añade una cuenta y escanea este código.</li>
        <li>Escribe el código de 6 cifras que te muestra.</li>
      </ol>
      <div class="enroll-body">
        <div class="qr">
          <img :src="enrollment.qrCode" alt="Código QR para la app autenticadora" width="168" height="168" />
        </div>
        <div class="enroll-side">
          <p class="secret-label">¿No puedes escanearlo? Escribe esta clave:</p>
          <code class="secret">{{ groupedSecret }}</code>
          <div class="field code-field">
            <label for="totp-code">Código de la app</label>
            <input
              id="totp-code"
              :value="code"
              type="text"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="7"
              placeholder="123456"
              :disabled="busy"
              @input="code = cleanTotpCode(($event.target as HTMLInputElement).value)"
            />
          </div>
        </div>
      </div>
      <p class="card-note warn">
        Si pierdes el móvil con la app no podrás entrar. Guarda la clave de arriba en un lugar seguro:
        con ella puedes volver a añadir la cuenta en otro móvil.
      </p>
      <div class="card-actions">
        <button type="submit" class="btn btn-primary" :disabled="busy || code.length !== 6">
          {{ busy ? 'Comprobando…' : 'Activar la verificación' }}
        </button>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="cancelEnroll">Cancelar</button>
      </div>
    </form>

    <!-- Activada -->
    <template v-else-if="mode === 'on'">
      <p class="card-lead status-on">
        <CheckCircleIcon class="status-icon" aria-hidden="true" />
        Activada{{ since ? ` desde el ${since}` : '' }}. Al entrar en un dispositivo nuevo te pediremos el código.
      </p>
      <div v-if="!confirmingOff" class="card-actions">
        <button type="button" class="btn-text is-danger" :disabled="busy || offline" @click="confirmingOff = true">Desactivar</button>
      </div>
      <div v-else class="card-actions">
        <span class="confirm-inline">¿Desactivarla? Bastará con la contraseña para entrar.</span>
        <button type="button" class="btn btn-danger" :disabled="busy" @click="turnOff">
          {{ busy ? 'Desactivando…' : 'Sí, desactivar' }}
        </button>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="confirmingOff = false">Cancelar</button>
      </div>
    </template>

    <p v-if="errorText" class="card-error" role="alert">{{ errorText }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { CheckCircleIcon, ShieldCheckIcon } from '@heroicons/vue/24/outline'
import { AuthRepository } from '@/repositories'
import { useToast } from '@/composables/useToast'
import { authErrorMessage } from '@/utils/authErrors'
import { cleanTotpCode } from '@/utils/mfa'

/** Tarjeta del perfil: activar o quitar la verificación en dos pasos (TOTP). */

const repository = new AuthRepository()
const { success } = useToast()

type Mode = 'loading' | 'off' | 'enrolling' | 'on'

const mode = ref<Mode>('loading')
const factor = ref<{ id: string; created_at: string } | null>(null)
const enrollment = ref<{ factorId: string; qrCode: string; secret: string } | null>(null)
const code = ref('')
const busy = ref(false)
const confirmingOff = ref(false)
const errorText = ref('')
const offline = ref(typeof navigator !== 'undefined' && !navigator.onLine)

const since = computed(() =>
  factor.value ? new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(factor.value.created_at)) : ''
)
/** La clave en grupos de 4, más fácil de copiar a mano */
const groupedSecret = computed(() => enrollment.value?.secret.match(/.{1,4}/g)?.join(' ') ?? '')

const setOnline = () => (offline.value = false)
const setOffline = () => (offline.value = true)

onMounted(async () => {
  window.addEventListener('online', setOnline)
  window.addEventListener('offline', setOffline)
  try {
    factor.value = await repository.verifiedTotpFactor()
    mode.value = factor.value ? 'on' : 'off'
  } catch {
    mode.value = 'off'
    errorText.value = 'No se pudo comprobar la verificación en dos pasos.'
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('online', setOnline)
  window.removeEventListener('offline', setOffline)
})

async function startEnroll() {
  busy.value = true
  errorText.value = ''
  try {
    enrollment.value = await repository.enrollTotp()
    code.value = ''
    mode.value = 'enrolling'
  } catch (err) {
    errorText.value = authErrorMessage(err, 'No se pudo empezar a activarla. Inténtalo de nuevo.')
  } finally {
    busy.value = false
  }
}

async function confirmEnroll() {
  if (!enrollment.value || code.value.length !== 6) return
  busy.value = true
  errorText.value = ''
  try {
    await repository.verifyTotp(enrollment.value.factorId, code.value)
    factor.value = await repository.verifiedTotpFactor()
    enrollment.value = null
    mode.value = 'on'
    success('Verificación en dos pasos activada')
  } catch (err) {
    errorText.value = authErrorMessage(err, 'El código no es válido. Inténtalo de nuevo.')
    code.value = ''
  } finally {
    busy.value = false
  }
}

async function cancelEnroll() {
  const pending = enrollment.value
  enrollment.value = null
  mode.value = 'off'
  errorText.value = ''
  // El factor a medio activar no sirve: fuera (si falla, se quita en el siguiente intento)
  if (pending) await repository.unenrollTotp(pending.factorId).catch(() => {})
}

async function turnOff() {
  if (!factor.value) return
  busy.value = true
  errorText.value = ''
  try {
    await repository.unenrollTotp(factor.value.id)
    factor.value = null
    confirmingOff.value = false
    mode.value = 'off'
    success('Verificación en dos pasos desactivada')
  } catch (err) {
    errorText.value = authErrorMessage(err, 'No se pudo desactivar. Inténtalo de nuevo.')
  } finally {
    busy.value = false
  }
}
</script>

<style scoped src="./profile-ui.css"></style>
<style scoped src="./settings-card.css"></style>

<style scoped>
.enroll-steps {
  margin: 0.25rem 0 1rem;
  padding-left: 1.25rem;
  list-style: decimal;
  font-size: 0.9375rem;
  color: var(--color-gray-700);
}

.enroll-body {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 1.25rem;
}

/* El QR siempre sobre blanco, también en modo oscuro, para que lo lea la cámara */
.qr {
  flex-shrink: 0;
  padding: 0.5rem;
  background: #ffffff;
  border: 1px solid var(--color-line);
  border-radius: 10px;
  line-height: 0;
}

.enroll-side {
  flex: 1 1 14rem;
  min-width: 0;
}

.secret-label {
  margin: 0 0 0.25rem;
  font-size: 0.875rem;
  color: var(--color-gray-600);
}

.secret {
  display: block;
  margin-bottom: 1rem;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 0.9375rem;
  letter-spacing: 0.04em;
  color: var(--color-gray-900);
  overflow-wrap: anywhere;
}

.code-field {
  max-width: 12rem;
}

.code-field input {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.15em;
}

.warn {
  margin: 1rem 0;
  color: var(--color-amber-ink);
}

.status-on {
  display: flex;
  align-items: flex-start;
  gap: 0.375rem;
}

.status-icon {
  flex-shrink: 0;
  width: 1.25rem;
  height: 1.25rem;
  color: var(--color-success-strong);
}

.confirm-inline {
  font-size: 0.875rem;
  color: var(--color-gray-700);
}
</style>
