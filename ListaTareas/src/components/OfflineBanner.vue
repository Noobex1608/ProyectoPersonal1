<template>
  <Transition name="offline">
    <div v-if="!online" class="offline" role="status">
      <SignalSlashIcon class="offline-icon" aria-hidden="true" />
      <span>Sin conexión: ves lo último que se cargó.</span>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { SignalSlashIcon } from '@heroicons/vue/24/outline'

/**
 * Franja bajo la cabecera mientras el dispositivo no tiene red. Va dentro de la
 * barra fija para no tapar el chat ni el Pomodoro de abajo.
 */
const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
const update = () => (online.value = navigator.onLine)

onMounted(() => {
  window.addEventListener('online', update)
  window.addEventListener('offline', update)
})
onBeforeUnmount(() => {
  window.removeEventListener('online', update)
  window.removeEventListener('offline', update)
})
</script>

<style scoped>
.offline {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.4375rem 1rem;
  background: var(--color-gray-900);
  color: #fff;
  font-size: 0.8125rem;
  font-weight: 500;
  line-height: 1.35;
  text-align: center;
}

.offline-icon {
  flex-shrink: 0;
  width: 1rem;
  height: 1rem;
}

.offline-enter-active,
.offline-leave-active {
  transition: opacity 200ms ease;
}

.offline-enter-from,
.offline-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .offline-enter-active,
  .offline-leave-active {
    transition: none;
  }
}
</style>
