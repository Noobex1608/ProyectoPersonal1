<template>
  <div v-if="info" class="ai-notice" :class="`is-${info.kind}`" role="alert">
    <component :is="icon" class="ai-notice-icon" aria-hidden="true" />
    <div class="ai-notice-body">
      <p class="ai-notice-title">{{ info.title }}</p>
      <p class="ai-notice-text">{{ info.message }}</p>
    </div>
    <button v-if="info.retryable && retry" type="button" class="ai-notice-retry" @click="emit('retry')">
      Reintentar
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  ClockIcon,
  ExclamationCircleIcon,
  LockClosedIcon,
  SignalSlashIcon
} from '@heroicons/vue/24/outline'
import type { AIErrorInfo } from '@/services/aiErrors'

/**
 * Aviso de error de las funciones de IA. El límite diario se muestra en ámbar
 * y sin «Reintentar» (no serviría hasta mañana); los demás fallos, en rojo.
 */
const props = defineProps<{
  info: AIErrorInfo | null
  /** Muestra «Reintentar» cuando el error lo permite */
  retry?: boolean
}>()

const emit = defineEmits<{ retry: [] }>()

const icon = computed(() => {
  switch (props.info?.kind) {
    case 'limit':
    case 'busy':
      return ClockIcon
    case 'offline':
      return SignalSlashIcon
    case 'auth':
      return LockClosedIcon
    default:
      return ExclamationCircleIcon
  }
})
</script>

<style scoped>
.ai-notice {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  padding: 0.875rem 1rem;
  margin-bottom: 1.25rem;
  border: 1px solid var(--color-error-tint);
  border-radius: 8px;
  background: var(--color-error-wash);
  color: var(--color-error-ink);
}

.ai-notice.is-limit,
.ai-notice.is-busy {
  border-color: var(--color-amber-tint);
  background: var(--color-amber-wash);
  color: var(--color-amber-ink);
}

.ai-notice.is-offline {
  border-color: var(--color-gray-300);
  background: var(--color-gray-50);
  color: var(--color-gray-700);
}

.ai-notice-icon {
  width: 1.25rem;
  height: 1.25rem;
  flex-shrink: 0;
  margin-top: 0.0625rem;
}

.ai-notice-body {
  flex: 1;
  min-width: 0;
}

.ai-notice-title {
  margin: 0;
  font-size: 0.9375rem;
  font-weight: 600;
  line-height: 1.4;
}

.ai-notice-text {
  margin: 0.125rem 0 0;
  font-size: 0.875rem;
  line-height: 1.5;
}

.ai-notice-retry {
  flex-shrink: 0;
  align-self: center;
  padding: 0.375rem 0.75rem;
  border: 1px solid currentColor;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
}

.ai-notice-retry:hover {
  background: color-mix(in srgb, var(--color-surface) 60%, transparent);
}

.ai-notice-retry:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}
</style>
