<script setup lang="ts">
import { useAuthStore } from './stores/auth'
import ToastNotification from './components/ToastNotification.vue'
import PomodoroDock from './components/PomodoroDock.vue'
import UpdatePrompt from './components/UpdatePrompt.vue'
import { useAppBadge } from './composables/useAppBadge'
import { useWakeLock } from './composables/useWakeLock'
import { usePomodoroStore } from './stores/pomodoro'

// main.ts ya llama a authStore.initialize() antes de montar la app
const authStore = useAuthStore()

// Número de entregas atrasadas o de hoy en el icono de la app instalada
useAppBadge()

// Con el Pomodoro en marcha la pantalla no se apaga
const pomodoro = usePomodoroStore()
useWakeLock(() => pomodoro.running)
</script>

<template>
  <div id="app">
    <router-view v-if="!authStore.loading" />
    <div v-else class="loading-screen">
      <div class="spinner"></div>
      <p>Cargando...</p>
    </div>
    <PomodoroDock />
    <ToastNotification />
    <UpdatePrompt />
  </div>
</template>

<style scoped>
#app {
  min-height: 100vh;
}

.loading-screen {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-sandy) 100%);
  color: var(--color-gray-900);
}

.spinner {
  width: 50px;
  height: 50px;
  border: 4px solid color-mix(in srgb, currentColor 25%, transparent);
  border-top-color: currentColor;
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin-bottom: 1rem;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.loading-screen p {
  font-size: 1.25rem;
  font-weight: 500;
}
</style>
