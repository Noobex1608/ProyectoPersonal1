<template>
  <div class="tool">
    <PDFUploader
      v-if="!analysis"
      :loading="loading"
      @pdf-analyzed="(file: File, text: string) => emit('analyze', file, text)"
    />

    <div v-if="error" class="notice notice-error" role="alert">
      <ExclamationCircleIcon class="notice-icon" />
      <p class="pre-line">No se pudo analizar el PDF. {{ error }}</p>
      <button type="button" class="btn-icon-only small" aria-label="Cerrar aviso" @click="emit('dismiss-error')">
        <XMarkIcon class="btn-icon" />
      </button>
    </div>

    <article v-if="analysis" class="explanation">
      <div class="explanation-head">
        <h3>Resumen de {{ pdfName }}</h3>
        <button type="button" class="btn-text" @click="emit('clear')">Cambiar PDF</button>
      </div>
      <p class="lead">{{ analysis.summary }}</p>

      <template v-if="analysis.mainTopics.length">
        <h4 class="sub-head">Temas</h4>
        <ul class="tag-list">
          <li v-for="(topic, i) in analysis.mainTopics" :key="i">{{ topic }}</li>
        </ul>
      </template>

      <template v-if="analysis.keyConcepts.length">
        <h4 class="sub-head">Conceptos clave</h4>
        <dl class="concepts">
          <div v-for="(concept, i) in analysis.keyConcepts" :key="i" class="concept">
            <dt>{{ concept.term }}</dt>
            <dd>{{ concept.definition }}</dd>
          </div>
        </dl>
      </template>

      <details class="more">
        <summary>
          <ChevronRightIcon class="summary-icon" />
          Explicación detallada
        </summary>
        <div class="prose" v-html="markdownToSafeHtml(analysis.explanation)"></div>
      </details>

      <div class="tool-actions">
        <button type="button" class="btn btn-secondary" :disabled="examBusy" @click="emit('practice')">
          <ClipboardDocumentCheckIcon class="btn-icon" />
          Practicar con este PDF
        </button>
        <button type="button" class="btn btn-ghost" :disabled="mapBusy" @click="emit('mindmap')">
          <MapIcon class="btn-icon" />
          Mapa mental
        </button>
      </div>
    </article>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  ChevronRightIcon,
  ClipboardDocumentCheckIcon,
  ExclamationCircleIcon,
  MapIcon,
  XMarkIcon
} from '@heroicons/vue/24/outline'
import PDFUploader from '@/components/PDFUploader.vue'
import { markdownToSafeHtml } from '@/utils/markdown'
import type { PDFAnalysis } from '@/composables/useStudyMode'

/** Herramienta «PDF»: subir un PDF y leer su resumen. */
const props = defineProps<{
  analysis: PDFAnalysis | null
  loading: boolean
  error: string | null
  examBusy: boolean
  mapBusy: boolean
}>()

const emit = defineEmits<{
  analyze: [file: File, text: string]
  clear: []
  'dismiss-error': []
  practice: []
  mindmap: []
}>()

const pdfName = computed(() => props.analysis?.fileName.replace(/\.pdf$/i, '') ?? '')
</script>

<style scoped src="./study-ui.css"></style>
