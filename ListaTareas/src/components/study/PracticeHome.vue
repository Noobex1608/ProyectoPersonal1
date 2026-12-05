<template>
  <div class="practice-home">
    <div class="practice-start">
      <h3>Ponte a prueba</h3>
      <p>Un examen de 10 preguntas hecho con tu material. Te lo corrige al momento y guarda la nota.</p>
      <div class="tool-actions">
        <button type="button" class="btn btn-primary" :disabled="!hasExplanation" @click="emit('from-explanation')">
          De la explicación
        </button>
        <button type="button" class="btn btn-secondary" :disabled="!hasPdf" @click="emit('from-pdf')">
          Del PDF
        </button>
      </div>
      <p v-if="!hasExplanation && !hasPdf" class="hint">Necesitas una explicación o un PDF en la columna Material.</p>
    </div>

    <div class="history">
      <h3 class="history-head">Intentos anteriores</h3>
      <ul v-if="history.length" class="history-list">
        <li v-for="attempt in history" :key="attempt.id + attempt.date" class="attempt">
          <div class="attempt-text">
            <span class="attempt-topic">{{ attempt.topic }}</span>
            <span class="attempt-date">{{ formatDate(attempt.date) }}</span>
          </div>
          <span class="status-chip" :class="scoreTone(attempt.score)">{{ attempt.score }} %</span>
          <button type="button" class="btn-text" @click="emit('review', attempt)">Revisar</button>
        </li>
      </ul>
      <p v-else class="hint">Aún no has hecho exámenes. Tus notas aparecerán aquí.</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { scoreTone } from '@/utils/due'
import type { ExamHistory } from '@/composables/useStudyMode'

/** Columna de práctica sin examen abierto: empezar uno y ver las notas anteriores. */
defineProps<{
  hasExplanation: boolean
  hasPdf: boolean
  history: ExamHistory[]
}>()

const emit = defineEmits<{
  'from-explanation': []
  'from-pdf': []
  review: [attempt: ExamHistory]
}>()

function formatDate(date: string): string {
  return format(new Date(date), 'd MMM yyyy, HH:mm', { locale: es })
}
</script>

<style scoped src="./study-ui.css"></style>

<style scoped>
/* Práctica */

.practice-start h3,
.history-head {
  font-size: 1.125rem;
  font-weight: 700;
}

.practice-start p {
  margin: 0.375rem 0 0;
  font-size: 1rem;
  line-height: 1.6;
  color: var(--color-gray-600);
  max-width: 52ch;
}

.practice-start .hint {
  font-size: 0.875rem;
}

.history {
  margin-top: 2rem;
  padding-top: 1.5rem;
  border-top: 1px solid var(--color-line);
}

.history-head {
  font-size: 1rem;
  margin-bottom: 0.5rem;
}

.history-list {
  list-style: none;
}

.attempt {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.625rem 0;
  border-bottom: 1px solid var(--color-line);
}

.attempt-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.attempt-topic {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-gray-900);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.attempt-date {
  font-size: 0.75rem;
  color: var(--color-gray-600);
}
</style>
