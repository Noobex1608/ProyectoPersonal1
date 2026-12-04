<template>
  <form class="composer" :aria-labelledby="titleId" novalidate @submit.prevent="$emit('submit')">
    <header class="composer-header">
      <h2 :id="titleId" class="composer-title">{{ mode === 'edit' ? 'Editar categoría' : 'Nueva categoría' }}</h2>
      <button
        v-if="closable || mode === 'edit'"
        type="button"
        class="icon-btn"
        :aria-label="mode === 'edit' ? 'Cancelar la edición' : 'Cerrar'"
        @click="$emit('cancel')"
      >
        <XMarkIcon aria-hidden="true" />
      </button>
    </header>

    <!-- Vista previa: cómo se verá en la lista y en cada tarea -->
    <div class="preview" aria-hidden="true">
      <span class="preview-tile" :style="tileStyle(form.color)">{{ form.icon || initialLetter }}</span>
      <span class="preview-body">
        <span class="preview-name" :class="{ 'is-placeholder': !trimmedName }">{{ trimmedName || 'Nombre de la categoría' }}</span>
        <span class="preview-task">
          <span class="preview-check"></span>
          Así se verá en tus tareas
          <span class="preview-chip">
            <span class="preview-dot" :style="{ backgroundColor: form.color }"></span>
            {{ trimmedName || 'Categoría' }}
          </span>
        </span>
      </span>
    </div>

    <div class="field">
      <label :for="nameId" class="field-label">Nombre</label>
      <input
        :id="nameId"
        ref="nameInput"
        v-model="form.name"
        type="text"
        class="text-input"
        :class="{ 'has-error': nameError }"
        placeholder="Física, Trabajo, Inglés…"
        maxlength="40"
        autocomplete="off"
        :aria-invalid="!!nameError"
        :aria-describedby="nameError ? `${nameId}-error` : undefined"
      />
      <p v-if="nameError" :id="`${nameId}-error`" class="field-error">
        <ExclamationCircleIcon aria-hidden="true" />
        {{ nameError }}
      </p>
    </div>

    <fieldset class="field">
      <legend class="field-label">Color</legend>
      <div class="swatches">
        <label
          v-for="swatch in CATEGORY_SWATCHES"
          :key="swatch.value"
          class="swatch"
          :style="{ '--swatch': swatch.value }"
          :title="swatch.name"
        >
          <input v-model="form.color" type="radio" :name="`${nameId}-color`" :value="swatch.value" class="visually-hidden" />
          <span class="visually-hidden">{{ swatch.name }}</span>
          <CheckIcon class="swatch-check" aria-hidden="true" />
        </label>
        <label class="swatch swatch--custom" :class="{ 'is-custom': isCustomColor }" :style="{ '--swatch': form.color }" title="Otro color">
          <input v-model="form.color" type="color" class="color-input" aria-label="Elegir otro color" />
          <EyeDropperIcon v-if="!isCustomColor" class="swatch-icon" aria-hidden="true" />
          <CheckIcon v-else class="swatch-check" aria-hidden="true" />
        </label>
      </div>
    </fieldset>

    <fieldset class="field">
      <legend class="field-label">Icono</legend>
      <div class="icons">
        <label class="icon-option" title="Sin icono: se usa la inicial">
          <input v-model="form.icon" type="radio" :name="`${nameId}-icon`" value="" class="visually-hidden" />
          <span class="visually-hidden">Sin icono</span>
          <span class="icon-initial" aria-hidden="true">{{ initialLetter }}</span>
        </label>
        <label v-for="emoji in EMOJIS" :key="emoji.value" class="icon-option" :title="emoji.name">
          <input v-model="form.icon" type="radio" :name="`${nameId}-icon`" :value="emoji.value" class="visually-hidden" />
          <span class="visually-hidden">{{ emoji.name }}</span>
          <span aria-hidden="true">{{ emoji.value }}</span>
        </label>
      </div>
    </fieldset>

    <div class="composer-actions">
      <button v-if="mode === 'edit'" type="button" class="btn-ghost" @click="$emit('cancel')">Cancelar</button>
      <button type="submit" class="btn-primary" :disabled="saving">
        <template v-if="saving">Guardando…</template>
        <template v-else-if="mode === 'edit'">Guardar cambios</template>
        <template v-else>
          <PlusIcon class="btn-icon" aria-hidden="true" />
          Crear categoría
        </template>
      </button>
    </div>
  </form>
</template>

<script lang="ts">
export interface CategoryForm {
  name: string
  icon: string
  color: string
}

export const DEFAULT_COLOR = '#F06543'
</script>

<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { CheckIcon, EyeDropperIcon, PlusIcon, XMarkIcon, ExclamationCircleIcon } from '@heroicons/vue/24/outline'
import { CATEGORY_SWATCHES, tileStyle } from '../utils/categoryColor'

const props = defineProps<{
  mode: 'create' | 'edit'
  form: CategoryForm
  saving: boolean
  nameError: string
  closable?: boolean
}>()

defineEmits<{ submit: []; cancel: [] }>()

// Los emojis son contenido que elige el usuario, no iconos de la interfaz
const EMOJIS = [
  { value: '📚', name: 'Libros' },
  { value: '✏️', name: 'Lápiz' },
  { value: '🧮', name: 'Ábaco' },
  { value: '🧪', name: 'Laboratorio' },
  { value: '🌍', name: 'Mundo' },
  { value: '🗣️', name: 'Idiomas' },
  { value: '💻', name: 'Ordenador' },
  { value: '🎨', name: 'Arte' },
  { value: '🎵', name: 'Música' },
  { value: '💼', name: 'Trabajo' },
  { value: '🏠', name: 'Casa' },
  { value: '💪', name: 'Deporte' },
  { value: '❤️', name: 'Salud' },
  { value: '🛒', name: 'Compras' },
  { value: '🎯', name: 'Objetivos' }
]

const uid = useId()
const titleId = `${uid}-title`
const nameId = `${uid}-name`
const nameInput = ref<HTMLInputElement | null>(null)

const trimmedName = computed(() => props.form.name.trim())
const initialLetter = computed(() => trimmedName.value.charAt(0).toUpperCase() || 'A')
const isCustomColor = computed(
  () => !CATEGORY_SWATCHES.some(s => s.value.toLowerCase() === props.form.color.toLowerCase())
)

function focusName() {
  nameInput.value?.focus()
}

defineExpose({ focusName })
</script>

<style scoped>
.composer {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  padding: 1.25rem;
  background: #ffffff;
  border: 1px solid var(--color-line);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(26, 28, 29, 0.08);
}

.composer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: -0.25rem;
}

.composer-title {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 600;
  color: var(--color-gray-900);
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--color-gray-500);
}

.icon-btn:hover {
  background: var(--color-surface-muted);
  color: var(--color-gray-900);
}

.icon-btn svg {
  width: 1.25rem;
  height: 1.25rem;
}

/* Vista previa */
.preview {
  display: flex;
  align-items: center;
  gap: 0.875rem;
  padding: 0.875rem;
  background: var(--color-gray-50);
  border: 1px solid var(--color-line);
  border-radius: 12px;
}

.preview-tile {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 3rem;
  height: 3rem;
  border-radius: 12px;
  font-size: 1.5rem;
  font-weight: 700;
  line-height: 1;
  transition: background-color 200ms ease-out, color 200ms ease-out;
}

.preview-body {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  min-width: 0;
}

.preview-name {
  overflow: hidden;
  font-size: 1rem;
  font-weight: 600;
  color: var(--color-gray-900);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-name.is-placeholder {
  color: var(--color-gray-500);
  font-weight: 500;
}

.preview-task {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
  font-size: 0.75rem;
  color: var(--color-gray-500);
}

.preview-check {
  width: 0.75rem;
  height: 0.75rem;
  border: 1.5px solid var(--color-gray-400);
  border-radius: 9999px;
}

.preview-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  max-width: 10rem;
  overflow: hidden;
  font-weight: 600;
  color: var(--color-gray-700);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.preview-dot {
  flex-shrink: 0;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 9999px;
}

/* Campos */
.field {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: none;
}

.field-label {
  padding: 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-gray-700);
}

.text-input {
  min-height: 2.5rem;
  padding: 0 0.75rem;
  border: 1px solid var(--color-gray-300);
  border-radius: 8px;
  background: #ffffff;
  font-size: 1rem;
  color: var(--color-gray-900);
}

.text-input::placeholder {
  color: var(--color-gray-500);
}

.text-input:focus {
  border-color: var(--color-primary-tint);
  outline: none;
  box-shadow: 0 0 0 3px var(--color-primary-wash);
}

.text-input.has-error {
  border-color: var(--color-error-deep);
}

.field-error {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  margin: 0;
  font-size: 0.8125rem;
  color: var(--color-error-ink);
}

.field-error svg {
  width: 1rem;
  height: 1rem;
  flex-shrink: 0;
}

/* Muestras de color */
.swatches {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(2rem, 1fr));
  gap: 0.5rem;
}

.swatch {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  border-radius: 9999px;
  background: var(--swatch);
  color: #ffffff;
  cursor: pointer;
  transition: transform 160ms cubic-bezier(0.16, 1, 0.3, 1);
}

.swatch:hover {
  transform: scale(1.08);
}

.swatch-check {
  width: 1rem;
  height: 1rem;
  stroke-width: 3;
  opacity: 0;
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.35));
}

.swatch:has(input:checked) .swatch-check,
.swatch--custom.is-custom .swatch-check {
  opacity: 1;
}

.swatch:has(input:checked),
.swatch--custom.is-custom {
  box-shadow: 0 0 0 2px #ffffff, 0 0 0 4px var(--color-gray-900);
}

.swatch:has(input:focus-visible) {
  outline: 2px solid var(--color-primary);
  outline-offset: 4px;
}

.swatch--custom {
  background: #ffffff;
  border: 1.5px dashed var(--color-gray-400);
  color: var(--color-gray-500);
}

.swatch--custom.is-custom {
  border: none;
  background: var(--swatch);
  color: #ffffff;
}

.swatch-icon {
  width: 1rem;
  height: 1rem;
}

.color-input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}

/* Rejilla de iconos */
.icons {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 0.25rem;
}

.icon-option {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  border: 1px solid transparent;
  border-radius: 8px;
  font-size: 1.25rem;
  line-height: 1;
  cursor: pointer;
  transition: background-color var(--transition-fast), border-color var(--transition-fast);
}

.icon-option:hover {
  background: var(--color-surface-muted);
}

.icon-option:has(input:checked) {
  border-color: var(--color-primary-tint);
  background: var(--color-primary-wash);
}

.icon-option:has(input:focus-visible) {
  outline: 2px solid var(--color-primary);
  outline-offset: 1px;
}

.icon-initial {
  font-size: 0.9375rem;
  font-weight: 700;
  color: var(--color-gray-500);
}

/* Acciones */
.composer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

.btn-primary,
.btn-ghost {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  min-height: 2.5rem;
  padding: 0 1rem;
  border-radius: 8px;
  font-size: 0.875rem;
  font-weight: 600;
  white-space: nowrap;
  transition: background-color var(--transition-fast), border-color var(--transition-fast);
}

.btn-primary {
  flex: 1;
  border: 1px solid var(--color-primary-strong);
  background: var(--color-primary-strong);
  color: #ffffff;
}

.btn-primary:hover:not(:disabled) {
  border-color: var(--color-primary-ink);
  background: var(--color-primary-ink);
}

.btn-primary:disabled {
  opacity: 0.6;
}

.btn-ghost {
  border: 1px solid var(--color-gray-300);
  background: #ffffff;
  color: var(--color-gray-700);
}

.btn-ghost:hover {
  border-color: var(--color-gray-500);
  color: var(--color-gray-900);
}

.btn-icon {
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

@media (prefers-reduced-motion: reduce) {
  .swatch,
  .preview-tile {
    transition: none;
  }
}
</style>
