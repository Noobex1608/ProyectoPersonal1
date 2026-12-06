<template>
  <AuthLayout
    :title="authStore.mfaPending ? 'Verificación en dos pasos' : 'Entra en Apunta'"
    :lead="authStore.mfaPending ? undefined : 'Sigue donde lo dejaste.'"
  >
    <MfaCodeForm v-if="authStore.mfaPending" :verify="verifyAndEnter" />

    <form v-else @submit.prevent="handleLogin">
      <div class="form-group">
        <label for="email">Correo electrónico</label>
        <input
          id="email"
          v-model="email"
          type="email"
          required
          autocomplete="email"
          placeholder="tu@email.com"
          :disabled="loading"
        />
      </div>

      <div class="form-group">
        <div class="label-row">
          <label for="password">Contraseña</label>
          <router-link to="/forgot-password" class="field-link">¿Olvidaste tu contraseña?</router-link>
        </div>
        <input
          id="password"
          v-model="password"
          type="password"
          required
          autocomplete="current-password"
          :disabled="loading"
        />
      </div>

      <div v-if="errorMessage" class="error-message" role="alert">
        {{ errorMessage }}
      </div>

      <button type="submit" class="btn-primary" :disabled="loading">
        {{ loading ? 'Entrando…' : 'Iniciar sesión' }}
      </button>
    </form>

    <template #footer>
      <p v-if="authStore.mfaPending">
        <button type="button" class="link-button" @click="useOtherAccount">Entrar con otra cuenta</button>
      </p>
      <p v-else>¿Aún no tienes cuenta? <router-link to="/signup">Crea una</router-link></p>
    </template>
  </AuthLayout>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useToast } from '../composables/useToast'
import { safeRedirect } from '../utils/pwa'
import { authErrorMessage } from '../utils/authErrors'
import AuthLayout from '../components/auth/AuthLayout.vue'
import MfaCodeForm from '../components/auth/MfaCodeForm.vue'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const { success, error: showError } = useToast()

const email = ref('')
const password = ref('')
const loading = ref(false)
const errorMessage = ref('')

function enterApp() {
  success('¡Bienvenido!')
  // Vuelve a donde iba (p. ej. algo compartido hacia Apunta antes de entrar)
  router.push(safeRedirect(route.query.redirect))
}

/**
 * Al verificarse el código, mfaPending pasa a falso y este formulario se
 * desmonta: la navegación va aquí y no en un evento que ya nadie escucharía.
 */
async function verifyAndEnter(code: string) {
  await authStore.verifyMfa(code)
  enterApp()
}

async function useOtherAccount() {
  await authStore.signOut().catch(() => {})
  password.value = ''
}

async function handleLogin() {
  loading.value = true
  errorMessage.value = ''

  try {
    const { error } = await authStore.signIn(email.value, password.value)

    if (error) {
      errorMessage.value = authErrorMessage(error, 'No se pudo iniciar sesión.')
      showError(errorMessage.value)
    } else {
      // Con verificación en dos pasos, la plantilla pasa a pedir el código
      if (!authStore.mfaPending) enterApp()
    }
  } catch (err: unknown) {
    errorMessage.value = authErrorMessage(err)
    showError(errorMessage.value)
  } finally {
    loading.value = false
  }
}
</script>

<style scoped src="../components/auth/auth-ui.css"></style>
