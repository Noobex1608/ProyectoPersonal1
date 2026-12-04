<template>
  <div class="pdf-qa-section">
    <div class="qa-header">
      <h4 class="section-title">❓ Pregunta sobre el documento</h4>
      <p class="section-description">
        Haz preguntas específicas sobre el contenido. Solo se analizarán las secciones relevantes.
      </p>
    </div>

    <div class="qa-input-wrapper">
      <input
        v-model="question"
        type="text"
        placeholder="Ej: ¿Qué es la fotosíntesis?"
        class="qa-input"
        @keyup.enter="submitQuestion"
        :disabled="loading"
      />
      <button
        @click="submitQuestion"
        :disabled="!question.trim() || loading"
        class="ask-button"
      >
        <SparklesIcon v-if="!loading" class="button-icon" />
        <span class="spinner-sm" v-else></span>
        {{ loading ? 'Buscando...' : 'Preguntar' }}
      </button>
    </div>

    <!-- Respuesta -->
    <div v-if="answer" class="qa-answer">
      <div class="answer-header">
        <CheckCircleIcon class="answer-icon" />
        <h5>Respuesta</h5>
      </div>
      <div class="answer-content" v-html="formattedAnswer"></div>
    </div>

    <!-- Error -->
    <div v-if="error" class="qa-error">
      <ExclamationCircleIcon class="error-icon" />
      <p>{{ error }}</p>
    </div>

    <!-- Historial de preguntas -->
    <div v-if="history.length > 0" class="qa-history">
      <h5>Preguntas anteriores</h5>
      <div 
        v-for="(item, index) in history" 
        :key="index"
        class="history-item"
        @click="selectHistoryItem(item)"
      >
        <div class="history-question">{{ item.question }}</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { escapeHtml } from '../utils/html'
import { 
  SparklesIcon, 
  CheckCircleIcon, 
  ExclamationCircleIcon 
} from '@heroicons/vue/24/outline'

interface Props {
  pdfName: string
  onAsk: (question: string) => Promise<string>
}

const props = defineProps<Props>()

const question = ref('')
const answer = ref('')
const loading = ref(false)
const error = ref<string | null>(null)

interface HistoryItem {
  question: string
  answer: string
}

const history = ref<HistoryItem[]>([])

const formattedAnswer = computed(() => {
  if (!answer.value) return ''
  
  return escapeHtml(answer.value)
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br>')
    .replace(/^(.+)$/gm, '<p>$1</p>')
})

async function submitQuestion() {
  if (!question.value.trim() || loading.value) return

  loading.value = true
  error.value = null
  answer.value = ''

  try {
    const result = await props.onAsk(question.value)
    answer.value = result
    
    // Agregar al historial
    history.value.unshift({
      question: question.value,
      answer: result
    })

    // Mantener solo las últimas 5 preguntas
    if (history.value.length > 5) {
      history.value = history.value.slice(0, 5)
    }

    question.value = ''
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Error al procesar la pregunta'
    console.error('Error en pregunta:', err)
  } finally {
    loading.value = false
  }
}

function selectHistoryItem(item: HistoryItem) {
  answer.value = item.answer
  question.value = item.question
}
</script>

<style scoped>
.pdf-qa-section {
  margin-top: 2rem;
  padding: 1.5rem;
  background: var(--color-gray-50);
  border-radius: 12px;
  border: 2px solid var(--color-line);
}

.qa-header {
  margin-bottom: 1.5rem;
}

.section-title {
  font-size: 1.125rem;
  font-weight: 700;
  color: var(--color-gray-900);
  margin: 0 0 0.5rem 0;
}

.section-description {
  color: var(--color-gray-500);
  font-size: 0.875rem;
  margin: 0;
}

.qa-input-wrapper {
  display: flex;
  gap: 0.75rem;
  margin-bottom: 1.5rem;
}

.qa-input {
  flex: 1;
  padding: 0.875rem 1rem;
  border: 2px solid var(--color-line);
  border-radius: 8px;
  font-size: 1rem;
  transition: all 0.2s;
}

.qa-input:focus {
  outline: none;
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px rgba(240, 101, 67, 0.1);
}

.qa-input:disabled {
  background: var(--color-surface-muted);
  cursor: not-allowed;
}

.ask-button {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.875rem 1.5rem;
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-sandy) 100%);
  color: var(--color-gray-900);
  border: none;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
}

.ask-button:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow: 0 8px 16px rgba(240, 101, 67, 0.3);
}

.ask-button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.button-icon {
  width: 1.25rem;
  height: 1.25rem;
}

.spinner-sm {
  width: 1.25rem;
  height: 1.25rem;
  border: 2px solid color-mix(in srgb, currentColor 25%, transparent);
  border-top-color: currentColor;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.qa-answer {
  padding: 1.5rem;
  background: white;
  border-radius: 12px;
  border: 1px solid var(--color-success-tint);
  margin-bottom: 1rem;
}

.answer-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.answer-icon {
  width: 1.5rem;
  height: 1.5rem;
  color: var(--color-success);
}

.answer-header h5 {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
  color: var(--color-gray-900);
}

.answer-content {
  color: var(--color-gray-700);
  line-height: 1.7;
}

.answer-content :deep(p) {
  margin: 0 0 0.75rem 0;
}

.answer-content :deep(strong) {
  color: var(--color-primary-ink);
  font-weight: 600;
}

.qa-error {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 1rem;
  background: var(--color-error-wash);
  border: 2px solid var(--color-error-tint);
  border-radius: 8px;
  margin-bottom: 1rem;
}

.error-icon {
  width: 1.25rem;
  height: 1.25rem;
  color: var(--color-error-deep);
  flex-shrink: 0;
}

.qa-error p {
  margin: 0;
  color: var(--color-error-ink);
  font-size: 0.875rem;
}

.qa-history {
  margin-top: 1.5rem;
  padding-top: 1.5rem;
  border-top: 2px solid var(--color-line);
}

.qa-history h5 {
  margin: 0 0 1rem 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-gray-500);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.history-item {
  padding: 0.75rem 1rem;
  background: white;
  border: 1px solid var(--color-line);
  border-radius: 8px;
  margin-bottom: 0.5rem;
  cursor: pointer;
  transition: all 0.2s;
}

.history-item:hover {
  border-color: var(--color-primary);
  box-shadow: 0 2px 8px rgba(240, 101, 67, 0.1);
}

.history-question {
  color: var(--color-gray-700);
  font-size: 0.875rem;
}
</style>
