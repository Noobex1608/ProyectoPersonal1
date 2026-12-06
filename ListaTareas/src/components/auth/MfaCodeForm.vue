<template>
  <form novalidate @submit.prevent="submit">
    <p class="lead">Abre tu app autenticadora y escribe el código de 6 cifras de Apunta.</p>

    <div class="form-group">
      <label for="mfa-code">Código de verificación</label>
      <input
        id="mfa-code"
        ref="input"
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

    <div v-if="errorMessage" class="error-message" role="alert">{{ errorMessage }}</div>

    <button type="submit" class="btn-primary" :disabled="busy || code.length !== 6">
      {{ busy ? 'Comprobando…' : 'Verificar' }}
    </button>
  </form>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { cleanTotpCode } from '@/utils/mfa'
import { authErrorMessage } from '@/utils/authErrors'

/**
 * El segundo paso de la verificación: pide el código de la app autenticadora.
 * `verify` hace la comprobación; si falla, se muestra su error y se puede
 * volver a intentar.
 */
const props = defineProps<{ verify: (code: string) => Promise<void> }>()
const emit = defineEmits<{ verified: [] }>()

const code = ref('')
const busy = ref(false)
const errorMessage = ref('')
const input = ref<HTMLInputElement | null>(null)

onMounted(() => input.value?.focus())

async function submit() {
  if (code.value.length !== 6) return
  busy.value = true
  errorMessage.value = ''
  try {
    await props.verify(code.value)
    emit('verified')
  } catch (err) {
    errorMessage.value = authErrorMessage(err, 'El código no es válido. Comprueba que es el actual e inténtalo de nuevo.')
    code.value = ''
    input.value?.focus()
  } finally {
    busy.value = false
  }
}
</script>

<style scoped src="./auth-ui.css"></style>
