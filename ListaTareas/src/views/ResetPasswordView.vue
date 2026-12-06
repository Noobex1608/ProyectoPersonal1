<template>
  <div class="login-view">
    <div class="login-card">
      <div class="login-header">
        <div class="logo">
          <ClipboardDocumentListIcon class="logo-icon" aria-hidden="true" />
          <h1>Apunta</h1>
        </div>
        <p>Contraseña nueva</p>
      </div>

      <p v-if="state === 'checking'" class="lead" role="status">Comprobando el enlace…</p>

      <template v-else-if="state === 'invalid'">
        <div class="error-message" role="alert">{{ invalidMessage }}</div>
        <router-link to="/forgot-password" class="btn-primary btn-link">Pedir un enlace nuevo</router-link>
      </template>

      <template v-else-if="state === 'done'">
        <div class="success-message" role="status">Listo: ya puedes entrar con tu contraseña nueva.</div>
        <router-link to="/" class="btn-primary btn-link">Ir a Apunta</router-link>
      </template>

      <!-- Con verificación en dos pasos, el código antes de cambiar la contraseña -->
      <template v-else-if="state === 'mfa'">
        <MfaCodeForm :verify="authStore.verifyMfa" @verified="state = 'ready'" />
      </template>

      <form v-else @submit.prevent="handleSubmit">
        <p class="lead">Elige una contraseña nueva para {{ email || 'tu cuenta' }}.</p>

        <div class="form-group">
          <label for="password">Contraseña nueva</label>
          <input
            id="password"
            v-model="password"
            type="password"
            required
            minlength="6"
            autocomplete="new-password"
            :disabled="loading"
            aria-describedby="password-hint"
          />
          <p id="password-hint" class="hint">Al menos 6 caracteres.</p>
        </div>

        <div class="form-group">
          <label for="confirm">Repítela</label>
          <input
            id="confirm"
            v-model="confirm"
            type="password"
            required
            minlength="6"
            autocomplete="new-password"
            :disabled="loading"
          />
        </div>

        <div v-if="errorMessage" class="error-message" role="alert">{{ errorMessage }}</div>

        <button type="submit" class="btn-primary" :disabled="loading">
          {{ loading ? 'Guardando…' : 'Guardar contraseña' }}
        </button>
      </form>

      <div v-if="state !== 'done'" class="login-footer">
        <p><router-link to="/login">Volver a iniciar sesión</router-link></p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ClipboardDocumentListIcon } from '@heroicons/vue/24/outline'
import { AuthRepository } from '@/repositories'
import { useAuthStore } from '@/stores/auth'
import { authErrorMessage } from '@/utils/authErrors'
import { needsSecondFactor } from '@/utils/mfa'
import MfaCodeForm from '@/components/auth/MfaCodeForm.vue'

/**
 * Llega desde el correo de recuperación. Acepta los dos tipos de enlace:
 * - ?token_hash=…&type=recovery (plantilla actual): se verifica aquí y vale en
 *   cualquier dispositivo.
 * - ?code=… (flujo PKCE): supabase-js ya lo canjeó al cargar; solo funciona en
 *   el mismo navegador donde se pidió.
 * Con sesión abierta también sirve para cambiar la contraseña.
 */

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const repository = new AuthRepository()

const state = ref<'checking' | 'mfa' | 'ready' | 'invalid' | 'done'>('checking')
const invalidMessage = ref('El enlace caducó o ya se usó. Pide uno nuevo.')
const password = ref('')
const confirm = ref('')
const loading = ref(false)
const errorMessage = ref('')

const email = computed(() => authStore.user?.email ?? '')

function linkError(): string | null {
  // Supabase devuelve los enlaces caducados con el error en el hash o en la query
  const hash = new URLSearchParams(window.location.hash.slice(1))
  const description = hash.get('error_description') ?? (typeof route.query.error_description === 'string' ? route.query.error_description : null)
  return description
}

onMounted(async () => {
  const tokenHash = typeof route.query.token_hash === 'string' ? route.query.token_hash : null
  if (linkError()) {
    state.value = 'invalid'
    return
  }
  if (tokenHash) {
    try {
      await repository.verifyRecovery(tokenHash)
      // El token ya se usó: fuera de la URL para que una recarga no falle
      await router.replace({ query: {} })
      await authStore.initialize()
      state.value = needsSecondFactor(await repository.getSession()) ? 'mfa' : 'ready'
    } catch (err) {
      invalidMessage.value = authErrorMessage(err, 'El enlace caducó o ya se usó. Pide uno nuevo.')
      state.value = 'invalid'
    }
    return
  }
  const session = await repository.getSession().catch(() => null)
  state.value = !session ? 'invalid' : needsSecondFactor(session) ? 'mfa' : 'ready'
})

async function handleSubmit() {
  errorMessage.value = ''
  if (password.value !== confirm.value) {
    errorMessage.value = 'Las dos contraseñas no coinciden.'
    return
  }
  loading.value = true
  try {
    await repository.updatePassword(password.value)
    state.value = 'done'
  } catch (err) {
    errorMessage.value = authErrorMessage(err, 'No se pudo guardar la contraseña. Inténtalo de nuevo.')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped src="../components/auth/auth-ui.css"></style>

<style scoped>
.btn-link {
  display: block;
  text-align: center;
  text-decoration: none;
}
</style>
