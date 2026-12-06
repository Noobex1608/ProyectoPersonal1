<template>
  <AuthLayout title="Recupera tu cuenta">
    <div v-if="sent" class="success-message" role="status">
      Si hay una cuenta con <strong>{{ sentTo }}</strong>, te llegará un correo con un enlace para crear una
      contraseña nueva. Revisa también la carpeta de spam.
    </div>

    <template v-else>
      <p class="lead">Escribe el correo con el que te registraste y te mandamos un enlace para crear una contraseña nueva.</p>

      <form @submit.prevent="handleSubmit">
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

        <div v-if="errorMessage" class="error-message" role="alert">{{ errorMessage }}</div>

        <button type="submit" class="btn-primary" :disabled="loading">
          {{ loading ? 'Enviando…' : 'Enviar enlace' }}
        </button>
      </form>
    </template>

    <template #footer>
      <p><router-link to="/login">Volver a iniciar sesión</router-link></p>
    </template>
  </AuthLayout>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import AuthLayout from '@/components/auth/AuthLayout.vue'
import { AuthRepository } from '@/repositories'
import { authErrorMessage } from '@/utils/authErrors'

const repository = new AuthRepository()

const email = ref('')
const loading = ref(false)
const errorMessage = ref('')
const sent = ref(false)
const sentTo = ref('')

async function handleSubmit() {
  loading.value = true
  errorMessage.value = ''
  try {
    await repository.requestPasswordReset(email.value.trim())
    // El mismo aviso exista o no la cuenta: no se revela quién está registrado
    sentTo.value = email.value.trim()
    sent.value = true
  } catch (err) {
    errorMessage.value = authErrorMessage(err, 'No se pudo enviar el correo. Inténtalo de nuevo.')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped src="../components/auth/auth-ui.css"></style>
