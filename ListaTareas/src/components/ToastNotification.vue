<template>
  <section
    class="toast-region"
    aria-label="Avisos"
    aria-live="polite"
    @mouseenter="pauseAll"
    @mouseleave="resumeAll"
    @focusin="pauseAll"
    @focusout="resumeAll"
  >
    <transition-group name="toast" tag="ul" class="toast-list">
      <li
        v-for="toast in toasts"
        :key="toast.id"
        :class="['toast', `toast--${toast.type}`]"
      >
        <span class="toast-icon" aria-hidden="true">
          <component :is="ICONS[toast.type]" />
        </span>
        <p class="toast-message">
          <span class="visually-hidden">{{ LABELS[toast.type] }}: </span>{{ toast.message }}
        </p>
        <button
          type="button"
          class="toast-close"
          aria-label="Cerrar aviso"
          @click="remove(toast.id)"
        >
          <XMarkIcon aria-hidden="true" />
        </button>
      </li>
    </transition-group>
  </section>
</template>

<script setup lang="ts">
import {
  CheckCircleIcon,
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  XMarkIcon
} from '@heroicons/vue/24/outline'
import { useToast, type ToastType } from '../composables/useToast'

const { toasts, remove, pauseAll, resumeAll } = useToast()

const ICONS: Record<ToastType, typeof CheckCircleIcon> = {
  success: CheckCircleIcon,
  error: ExclamationCircleIcon,
  warning: ExclamationTriangleIcon,
  info: InformationCircleIcon
}

// Lo que oye un lector de pantalla antes del mensaje, ya que el color y el icono no se leen
const LABELS: Record<ToastType, string> = {
  success: 'Hecho',
  error: 'Error',
  warning: 'Atención',
  info: 'Aviso'
}
</script>

<style scoped>
.toast-region {
  view-transition-name: toasts;
  position: fixed;
  top: max(1rem, calc(var(--safe-top) + 0.5rem));
  right: 1rem;
  z-index: 9999;
  width: min(380px, calc(100vw - 2rem));
  pointer-events: none;
}

.toast-list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Cada estado define su tinta, su fondo suave y su borde; el resto es común */
.toast {
  --toast-ink: var(--color-gray-700);
  --toast-wash: var(--color-surface-muted);
  --toast-line: var(--color-line);

  pointer-events: auto;
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 0.75rem;
  padding: 0.625rem 0.5rem 0.625rem 0.75rem;
  background: var(--color-surface);
  border: 1px solid var(--toast-line);
  border-radius: 12px;
  box-shadow:
    0 10px 28px -10px rgba(26, 28, 29, 0.22),
    0 2px 6px rgba(26, 28, 29, 0.06);
  color: var(--color-gray-900);
}

.toast--success {
  --toast-ink: var(--color-success-ink);
  --toast-wash: var(--color-success-wash);
  --toast-line: var(--color-success-tint);
}

.toast--error {
  --toast-ink: var(--color-error-ink);
  --toast-wash: var(--color-error-wash);
  --toast-line: var(--color-error-tint);
}

.toast--warning {
  --toast-ink: var(--color-amber-ink);
  --toast-wash: var(--color-amber-wash);
  --toast-line: var(--color-amber-tint);
}

.toast-icon {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 9999px;
  background: var(--toast-wash);
  color: var(--toast-ink);
}

.toast-icon svg {
  width: 1.25rem;
  height: 1.25rem;
}

.toast-message {
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.toast-close {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--color-gray-500);
  transition: background-color var(--transition-fast), color var(--transition-fast);
}

.toast-close:hover {
  background: var(--color-surface-muted);
  color: var(--color-gray-900);
}

.toast-close svg {
  width: 1.125rem;
  height: 1.125rem;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  white-space: nowrap;
}

/* Entra cayendo un poco desde arriba; sale sin moverse para no distraer */
.toast-enter-active {
  transition:
    opacity 200ms cubic-bezier(0.16, 1, 0.3, 1),
    transform 360ms cubic-bezier(0.16, 1, 0.3, 1);
}

.toast-leave-active {
  position: absolute;
  width: 100%;
  transition: opacity 160ms ease-in, transform 160ms ease-in;
}

.toast-enter-from {
  opacity: 0;
  transform: translateY(-10px) scale(0.97);
}

.toast-leave-to {
  opacity: 0;
  transform: scale(0.96);
}

.toast-move {
  transition: transform 300ms cubic-bezier(0.16, 1, 0.3, 1);
}

@media (prefers-reduced-motion: reduce) {
  .toast-enter-active,
  .toast-leave-active,
  .toast-move {
    transition: opacity 150ms linear;
  }

  .toast-enter-from,
  .toast-leave-to {
    transform: none;
  }
}

@media (max-width: 640px) {
  .toast-region {
    right: 0.75rem;
    width: calc(100vw - 1.5rem);
  }
}
</style>
