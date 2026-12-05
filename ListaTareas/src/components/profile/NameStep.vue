<template>
  <form class="name-form" novalidate @submit.prevent="save">
    <div class="field">
      <label for="full-name">Nombre</label>
      <input id="full-name" v-model.trim="fullName" type="text" autocomplete="name" placeholder="Cómo quieres que te llamemos" />
    </div>
    <div class="field">
      <label for="email">Correo</label>
      <input id="email" type="email" :value="profile?.email" disabled aria-describedby="email-help" />
      <p id="email-help" class="help">El correo con el que entras no se puede cambiar.</p>
    </div>
    <div class="form-actions">
      <button type="submit" class="btn btn-primary" :disabled="saving || !changed">
        {{ saving ? 'Guardando…' : 'Guardar nombre' }}
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { OFFLINE_QUEUED_MESSAGE } from '@/utils/networkError'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'

/** Paso «Tu nombre»: cambiar el nombre con el que saludan la app y el bot. */
const authStore = useAuthStore()
const { success, info, error } = useToast()

const profile = computed(() => authStore.profile)
const fullName = ref(profile.value?.full_name ?? '')
const saving = ref(false)
const changed = computed(() => fullName.value !== (profile.value?.full_name ?? ''))

// Si el perfil llega después de montar el paso, se rellena el nombre
watch(() => profile.value?.full_name, value => {
  if (!saving.value) fullName.value = value ?? ''
})

async function save() {
  saving.value = true
  try {
    const result = await authStore.updateProfile({ full_name: fullName.value || null })
    if (result?.error) {
      error('No se pudo guardar el nombre. Inténtalo de nuevo.')
      return
    }
    if (result?.queued) info(OFFLINE_QUEUED_MESSAGE)
    else success('Nombre guardado')
  } finally {
    saving.value = false
  }
}
</script>

<style scoped src="./profile-ui.css"></style>

<style scoped>
/* Formularios */
.name-form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
  gap: 1rem 1.5rem;
}

.name-form .form-actions {
  grid-column: 1 / -1;
}
</style>
