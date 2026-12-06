<template>
  <Transition name="update">
    <div v-if="needRefresh && !dismissed" class="update" role="status">
      <ArrowPathIcon class="update-icon" aria-hidden="true" />
      <p class="update-text">Hay una versión nueva de Apunta.</p>
      <div class="update-actions">
        <button type="button" class="update-later" @click="dismissed = true">Luego</button>
        <button type="button" class="update-now" :disabled="updating" @click="update">
          {{ updating ? 'Actualizando…' : 'Actualizar' }}
        </button>
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useRegisterSW } from 'virtual:pwa-register/vue'
import { ArrowPathIcon } from '@heroicons/vue/24/outline'
import { isOffline } from '@/utils/networkError'

/**
 * Registra el service worker y avisa cuando hay una versión nueva, en vez de
 * recargar sola (se perdería lo que se está escribiendo). «Luego» la deja para la
 * próxima vez que se abra la app: entonces ya entra la nueva.
 */

// Una app instalada puede pasar días abierta: se busca versión nueva cada hora
// y cada vez que se vuelve a ella
const CHECK_EVERY_MS = 60 * 60 * 1000

let interval: ReturnType<typeof setInterval> | undefined
let registration: ServiceWorkerRegistration | undefined

function checkForUpdate() {
  if (!registration || isOffline() || registration.installing) return
  registration.update().catch(() => {})
}

function onVisible() {
  if (document.visibilityState === 'visible') checkForUpdate()
}

const { needRefresh, updateServiceWorker } = useRegisterSW({
  onRegisteredSW(_url, reg) {
    registration = reg
    if (!reg) return
    interval = setInterval(checkForUpdate, CHECK_EVERY_MS)
    document.addEventListener('visibilitychange', onVisible)
  },
  onRegisterError(error) {
    console.error('No se pudo registrar el service worker:', error)
  }
})

const dismissed = ref(false)
const updating = ref(false)

async function update() {
  updating.value = true
  // Activa la versión nueva y recarga la página. Si la página no la controlaba
  // ningún service worker (p. ej. la primera visita), no llega el aviso que dispara
  // la recarga: se recarga a mano, que ya trae la versión nueva
  setTimeout(() => window.location.reload(), 3000)
  await updateServiceWorker(true)
}

onBeforeUnmount(() => {
  clearInterval(interval)
  document.removeEventListener('visibilitychange', onVisible)
})
</script>

<style scoped>
.update {
  view-transition-name: update-prompt;
  position: fixed;
  left: 50%;
  bottom: calc(1rem + var(--safe-bottom));
  z-index: 70;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: max-content;
  max-width: calc(100vw - 1.5rem);
  padding: 0.625rem 0.625rem 0.625rem 1rem;
  border-radius: 12px;
  background: var(--color-snackbar);
  color: #fff;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
  transform: translateX(-50%);
}

/* Con el Pomodoro abajo, el aviso se pone encima */
:global(body.has-pomodoro-dock) .update {
  bottom: calc(5.5rem + var(--safe-bottom));
}

.update-icon {
  flex-shrink: 0;
  width: 1.25rem;
  height: 1.25rem;
}

.update-text {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 500;
  line-height: 1.35;
}

.update-actions {
  display: flex;
  flex-shrink: 0;
  gap: 0.375rem;
}

.update-later,
.update-now {
  min-height: 2.25rem;
  padding: 0 0.875rem;
  border: none;
  border-radius: 8px;
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
}

.update-later {
  background: transparent;
  color: rgba(255, 255, 255, 0.8);
}

.update-later:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.1);
}

.update-now {
  background: var(--color-primary-strong);
  color: var(--color-gray-900);
}

.update-now:hover:not(:disabled) {
  background: var(--color-primary-deep);
}

.update-now:disabled {
  opacity: 0.7;
  cursor: progress;
}

.update-later:focus-visible,
.update-now:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 2px;
}

.update-enter-active,
.update-leave-active {
  transition: opacity 200ms ease, transform 250ms cubic-bezier(0.16, 1, 0.3, 1);
}

.update-enter-from,
.update-leave-to {
  opacity: 0;
  transform: translate(-50%, 0.75rem);
}

@media (max-width: 480px) {
  .update {
    left: 0.75rem;
    right: 0.75rem;
    width: auto;
    max-width: none;
    transform: none;
  }

  .update-text {
    flex: 1;
  }

  .update-enter-from,
  .update-leave-to {
    transform: translateY(0.75rem);
  }
}

@media (prefers-reduced-motion: reduce) {
  .update-enter-active,
  .update-leave-active {
    transition: none;
  }
}
</style>
