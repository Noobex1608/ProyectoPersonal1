<template>
  <AuthLayout title="Crea tu cuenta" lead="Tus entregas, sus avisos y tu estudio en un solo sitio.">
    <form @submit.prevent="handleSignup">
      <div class="form-group">
        <label for="fullName">Nombre</label>
        <input
          id="fullName"
          v-model="fullName"
          type="text"
          autocomplete="name"
          placeholder="Cómo quieres que te saludemos"
          :disabled="loading"
        />
      </div>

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
        <label for="password">Contraseña</label>
        <input
          id="password"
          v-model="password"
          type="password"
          required
          minlength="6"
          autocomplete="new-password"
          aria-describedby="password-hint"
          :disabled="loading"
        />
        <p id="password-hint" class="hint">Al menos 6 caracteres.</p>
      </div>

      <div class="form-group">
        <label for="confirmPassword">Repite la contraseña</label>
        <input
          id="confirmPassword"
          v-model="confirmPassword"
          type="password"
          required
          autocomplete="new-password"
          :disabled="loading"
        />
      </div>

      <div v-if="errorMessage" class="error-message" role="alert">
        {{ errorMessage }}
      </div>

      <button type="submit" class="btn-primary" :disabled="loading">
        {{ loading ? 'Creando cuenta…' : 'Crear cuenta' }}
      </button>
    </form>

    <template #footer>
      <p>¿Ya tienes cuenta? <router-link to="/login">Entra</router-link></p>
    </template>
  </AuthLayout>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useToast } from '../composables/useToast'
import { authErrorMessage } from '../utils/authErrors'
import AuthLayout from '../components/auth/AuthLayout.vue'

const router = useRouter()
const authStore = useAuthStore()
const { success, error: showError } = useToast()

const fullName = ref('')
const email = ref('')
const password = ref('')
const confirmPassword = ref('')
const loading = ref(false)
const errorMessage = ref('')

async function handleSignup() {
  loading.value = true
  errorMessage.value = ''

  // Validate passwords match
  if (password.value !== confirmPassword.value) {
    errorMessage.value = 'Las contraseñas no coinciden'
    showError(errorMessage.value)
    loading.value = false
    return
  }

  try {
    const { error } = await authStore.signUp(email.value, password.value, fullName.value)

    if (error) {
      errorMessage.value = authErrorMessage(error, 'No se pudo crear la cuenta.')
      showError(errorMessage.value)
    } else {
      success('¡Cuenta creada exitosamente! Por favor verifica tu correo.')
      router.push('/login')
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
