<template>
  <Transition name="offline">
    <div v-if="!online" class="offline" role="status">
      <SignalSlashIcon class="offline-icon" aria-hidden="true" />
      <span>Sin conexión. Ves lo último que se cargó; la IA y los cambios vuelven cuando haya red.</span>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { SignalSlashIcon } from '@heroicons/vue/24/outline'

/** Aviso fijo mientras el dispositivo no tiene red (la app sigue abriendo gracias a la PWA). */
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
  position: fixed;
  left: 50%;
  bottom: calc(1rem + env(safe-area-inset-bottom, 0px));
  z-index: 60;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  max-width: min(36rem, calc(100vw - 2rem));
  padding: 0.625rem 1rem;
  border-radius: 10px;
  background: var(--color-gray-900);
  color: #fff;
  font-size: 0.875rem;
  line-height: 1.4;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
  transform: translateX(-50%);
}

.offline-icon {
  flex-shrink: 0;
  width: 1.125rem;
  height: 1.125rem;
}

.offline-enter-active,
.offline-leave-active {
  transition: opacity 200ms ease, transform 200ms cubic-bezier(0.16, 1, 0.3, 1);
}

.offline-enter-from,
.offline-leave-to {
  opacity: 0;
  transform: translate(-50%, 0.5rem);
}

@media (prefers-reduced-motion: reduce) {
  .offline-enter-active,
  .offline-leave-active {
    transition: none;
  }
}
</style>
