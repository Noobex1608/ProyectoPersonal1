<template>
  <div class="login-view">
    <div class="login-card">
      <div class="login-header">
        <div class="logo">
          <ClipboardDocumentListIcon class="logo-icon" />
          <h1>Apunta</h1>
        </div>
        <p>Inicia sesión para continuar</p>
      </div>

      <form @submit.prevent="handleLogin">
        <div class="form-group">
          <label for="email">Correo electrónico</label>
          <input 
            type="email" 
            id="email" 
            v-model="email" 
            required
            placeholder="tu@email.com"
            :disabled="loading"
          />
        </div>

        <div class="form-group">
          <label for="password">Contraseña</label>
          <input 
            type="password" 
            id="password" 
            v-model="password" 
            required
            placeholder="••••••••"
            :disabled="loading"
          />
          <router-link to="/forgot-password" class="field-link">¿Olvidaste tu contraseña?</router-link>
        </div>

        <div v-if="errorMessage" class="error-message" role="alert">
          {{ errorMessage }}
        </div>

        <button type="submit" class="btn-primary" :disabled="loading">
          {{ loading ? 'Iniciando sesión...' : 'Iniciar Sesión' }}
        </button>
      </form>

      <div class="login-footer">
        <p>¿No tienes cuenta? <router-link to="/signup">Regístrate aquí</router-link></p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useToast } from '../composables/useToast'
import { safeRedirect } from '../utils/pwa'
import { authErrorMessage } from '../utils/authErrors'
import { ClipboardDocumentListIcon } from '@heroicons/vue/24/outline'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const { success, error: showError } = useToast()

const email = ref('')
const password = ref('')
const loading = ref(false)
const errorMessage = ref('')

async function handleLogin() {
  loading.value = true
  errorMessage.value = ''

  try {
    const { error } = await authStore.signIn(email.value, password.value)

    if (error) {
      errorMessage.value = authErrorMessage(error, 'No se pudo iniciar sesión.')
      showError(errorMessage.value)
    } else {
      success('¡Bienvenido!')
      // Vuelve a donde iba (p. ej. algo compartido hacia Apunta antes de entrar)
      router.push(safeRedirect(route.query.redirect))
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
