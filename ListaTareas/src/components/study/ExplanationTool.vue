<template>
  <div class="tool">
    <form class="ask" @submit.prevent="emit('submit')">
      <label for="study-topic" class="sr-only">Tema a explicar</label>
      <input
        id="study-topic"
        v-model="topic"
        type="text"
        class="ask-input"
        placeholder="¿Qué no te queda claro? Ej: cuándo elegir u y dv"
        autocomplete="off"
      />
      <button type="submit" class="btn btn-primary" :disabled="!topic.trim() || loading">
        <span v-if="loading" class="spinner" aria-hidden="true"></span>
        <SparklesIcon v-else class="btn-icon" />
        {{ loading ? 'Explicando…' : 'Explicar' }}
      </button>
    </form>

    <div v-if="error" class="notice notice-error" role="alert">
      <ExclamationCircleIcon class="notice-icon" />
      <p>No se pudo generar la explicación. {{ error }} Inténtalo de nuevo en un momento.</p>
    </div>

    <div v-if="loading" class="skeleton" aria-hidden="true">
      <span></span><span></span><span></span><span class="short"></span>
    </div>

    <article v-else-if="content" class="explanation">
      <div class="explanation-head">
        <h3>{{ title }}</h3>
        <button type="button" class="btn-text" @click="emit('clear')">Borrar</button>
      </div>
      <div class="prose" v-html="markdownToSafeHtml(content.explanation || '')"></div>

      <template v-if="content.keyPoints?.length">
        <h4 class="sub-head">Puntos clave</h4>
        <ul class="dot-list">
          <li v-for="(point, i) in content.keyPoints" :key="i">{{ point }}</li>
        </ul>
      </template>

      <template v-if="content.examples?.length">
        <h4 class="sub-head">Ejemplos</h4>
        <ul class="example-list">
          <li v-for="(example, i) in content.examples" :key="i">{{ example }}</li>
        </ul>
      </template>

      <div class="tool-actions">
        <button type="button" class="btn btn-secondary" :disabled="examBusy" @click="emit('practice')">
          <ClipboardDocumentCheckIcon class="btn-icon" />
          Practicar con esto
        </button>
        <button type="button" class="btn btn-ghost" :disabled="mapBusy" @click="emit('mindmap')">
          <MapIcon class="btn-icon" />
          Mapa mental
        </button>
      </div>
    </article>

    <p v-else-if="!error" class="tool-empty">
      Escribe lo que quieras entender, o pulsa «Explicar» para repasar la entrega elegida desde cero.
    </p>
  </div>
</template>

<script setup lang="ts">
import {
  ClipboardDocumentCheckIcon,
  ExclamationCircleIcon,
  MapIcon,
  SparklesIcon
} from '@heroicons/vue/24/outline'
import { markdownToSafeHtml } from '@/utils/markdown'
import type { FreeStudyContent } from '@/composables/useStudyMode'

/** Herramienta «Explicación»: pedir a la IA que explique un tema y leer la respuesta. */
defineProps<{
  content: FreeStudyContent | null
  title: string
  loading: boolean
  error: string | null
  examBusy: boolean
  mapBusy: boolean
}>()

const topic = defineModel<string>('topic', { required: true })

const emit = defineEmits<{
  submit: []
  clear: []
  practice: []
  mindmap: []
}>()
</script>

<style scoped src="./study-ui.css"></style>
