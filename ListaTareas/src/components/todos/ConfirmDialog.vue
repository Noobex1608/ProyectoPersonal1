<template>
  <Teleport to="body">
    <div v-if="open" class="modal-overlay" @click.self="emit('cancel')">
      <div class="modal" role="alertdialog" aria-modal="true" :aria-labelledby="titleId">
        <h3 :id="titleId">{{ title }}</h3>
        <p v-if="subject" class="modal-subject">«{{ subject }}»</p>
        <p class="modal-text">{{ text }}</p>
        <div class="modal-actions">
          <button type="button" class="btn-ghost" @click="emit('cancel')">Cancelar</button>
          <button type="button" class="btn-danger" @click="emit('confirm')">{{ confirmLabel }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { useId } from 'vue'

/** Confirmación de un borrado. `subject` es lo que se borra, entre comillas. */
defineProps<{
  open: boolean
  title: string
  text: string
  confirmLabel: string
  subject?: string
}>()

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()

const titleId = useId()
</script>

<style scoped src="./todos-ui.css"></style>

<style scoped>
/* Modales de confirmación */
.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  place-items: center;
  padding: 1rem;
  padding-top: max(1rem, var(--safe-top));
  background: rgba(26, 28, 29, 0.5);
}

.modal {
  width: min(420px, 100%);
  padding: 1.5rem;
  background: var(--color-surface);
  border-radius: 12px;
  box-shadow: 0 24px 48px -16px rgba(26, 28, 29, 0.35);
}

.modal h3 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--color-gray-900);
}

.modal-subject {
  margin: 0.5rem 0 0;
  font-weight: 600;
  color: var(--color-gray-700);
}

.modal-text {
  margin: 0.5rem 0 0;
  font-size: 0.875rem;
  color: var(--color-gray-500);
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 1.5rem;
}
</style>
