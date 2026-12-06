<template>
  <div class="exam-generator">
    <!-- Examen en curso -->
    <div v-if="exam && !showResults" class="exam">
      <div class="exam-head">
        <div class="exam-heading">
          <h3 class="exam-title">{{ exam.topic }}</h3>
          <p class="exam-meta">{{ exam.questions.length }} preguntas · {{ exam.totalPoints }} puntos</p>
        </div>
        <span
          v-if="exam.timeLimit && isTimerActive"
          class="exam-timer"
          :class="{ warning: timeRemaining < 300 }"
          role="timer"
          :aria-label="`Quedan ${formatTime(timeRemaining)}`"
        >
          <ClockIcon class="timer-icon" />
          {{ formatTime(timeRemaining) }}
        </span>
      </div>

      <div class="exam-progress">
        <div class="progress-bar" aria-hidden="true">
          <div class="progress-fill" :style="{ transform: `scaleX(${progressPercentage / 100})` }"></div>
        </div>
        <span class="progress-text">{{ answeredCount }} de {{ exam.questions.length }} respondidas</span>
      </div>

      <ol class="questions">
        <li v-for="(question, index) in exam.questions" :key="question.id" class="question">
          <fieldset>
            <legend class="question-text">
              <span class="question-num">{{ index + 1 }}.</span>
              {{ question.question }}
            </legend>
            <p class="question-meta">
              {{ question.points }} pts · {{ difficultyLabels[question.difficulty] ?? 'Media' }}
            </p>

            <div v-if="question.type === 'multiple-choice'" class="options">
              <label
                v-for="(option, optionIndex) in question.options"
                :key="optionIndex"
                class="option"
                :class="{ chosen: answers[question.id] === option }"
              >
                <input
                  v-model="answers[question.id]"
                  type="radio"
                  :name="`question-${question.id}`"
                  :value="option"
                  class="option-input"
                />
                <span class="option-label">{{ option }}</span>
              </label>
            </div>

            <div v-else-if="question.type === 'true-false'" class="options options-two">
              <label class="option" :class="{ chosen: answers[question.id] === 'true' }">
                <input v-model="answers[question.id]" type="radio" :name="`question-${question.id}`" value="true" class="option-input" />
                <span class="option-label">Verdadero</span>
              </label>
              <label class="option" :class="{ chosen: answers[question.id] === 'false' }">
                <input v-model="answers[question.id]" type="radio" :name="`question-${question.id}`" value="false" class="option-input" />
                <span class="option-label">Falso</span>
              </label>
            </div>

            <input
              v-else-if="question.type === 'short-answer'"
              v-model="answers[question.id]"
              type="text"
              class="answer-input"
              placeholder="Tu respuesta"
              :aria-label="`Respuesta a la pregunta ${index + 1}`"
            />

            <textarea
              v-else-if="question.type === 'essay'"
              v-model="answers[question.id]"
              rows="5"
              class="answer-input answer-essay"
              placeholder="Desarrolla tu respuesta"
              :aria-label="`Respuesta a la pregunta ${index + 1}`"
            ></textarea>
          </fieldset>
        </li>
      </ol>

      <div class="exam-actions">
        <button type="button" class="btn btn-ghost" @click.prevent="handleClose">Salir</button>
        <span v-if="!canSubmit" class="submit-hint">Te faltan {{ exam.questions.length - answeredCount }}</span>
        <button type="button" class="btn btn-primary" :disabled="!canSubmit || loading" @click="submitExam()">
          <span v-if="loading" class="spinner-sm" aria-hidden="true"></span>
          <CheckCircleIcon v-else class="btn-icon" />
          {{ loading ? 'Corrigiendo…' : 'Enviar y corregir' }}
        </button>
      </div>
    </div>

    <!-- Resultados -->
    <div v-else-if="showResults && examResult" class="results">
      <div class="score" :class="getScoreClass(examResult.percentage)">
        <span class="score-number">{{ examResult.percentage }}<small>%</small></span>
        <div class="score-text">
          <span class="score-label">{{ getScoreLabel(examResult.percentage) }}</span>
          <span class="score-detail">
            {{ examResult.correctAnswers }} de {{ examResult.details?.length || 0 }} correctas
          </span>
        </div>
      </div>

      <h3 class="review-title">Revisión</h3>
      <ol class="review">
        <li
          v-for="(detail, index) in examResult.details"
          :key="detail.questionId"
          class="review-item"
          :class="detail.isCorrect ? 'correct' : 'incorrect'"
        >
          <div class="review-head">
            <span class="review-num">Pregunta {{ index + 1 }}</span>
            <span class="review-status">
              <CheckCircleIcon v-if="detail.isCorrect" class="status-icon" />
              <XCircleIcon v-else class="status-icon" />
              {{ detail.isCorrect ? 'Correcta' : 'Incorrecta' }}
            </span>
          </div>
          <p class="review-question">{{ getQuestion(detail.questionId)?.question || 'Pregunta no disponible' }}</p>
          <dl class="review-answers">
            <div>
              <dt>Tu respuesta</dt>
              <dd>{{ formatAnswer(detail.userAnswer) || 'Sin responder' }}</dd>
            </div>
            <div v-if="!detail.isCorrect">
              <dt>Correcta</dt>
              <dd class="right">{{ formatAnswer(detail.correctAnswer) }}</dd>
            </div>
          </dl>
          <p v-if="getQuestion(detail.questionId)?.explanation" class="review-why">
            <LightBulbIcon class="why-icon" />
            {{ getQuestion(detail.questionId)?.explanation }}
          </p>
        </li>
      </ol>

      <div class="exam-actions">
        <button type="button" class="btn btn-primary" @click.prevent="handleClose">Cerrar revisión</button>
      </div>
    </div>

    <!-- Preparando -->
    <div v-else-if="loading" class="loading-state" role="status">
      <span class="spinner-lg" aria-hidden="true"></span>
      <p>Preparando tus preguntas…</p>
    </div>

    <!-- Sin examen -->
    <div v-else class="empty-state">
      <p>No hay ningún examen abierto.</p>
    </div>

    <!-- Confirmación de salida: protege respuestas sin enviar -->
    <div v-if="showExitModal" class="modal-overlay" @click="showExitModal = false">
      <div
        class="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="exit-title"
        aria-describedby="exit-desc"
        @click.stop
        @keydown.esc="showExitModal = false"
      >
        <h3 id="exit-title" class="modal-title">¿Salir del examen?</h3>
        <p id="exit-desc" class="modal-text">{{ answeredCount === 1 ? 'Perderás la respuesta que llevas.' : `Perderás las ${answeredCount} respuestas que llevas.` }} La nota no se guardará.</p>
        <div class="modal-actions">
          <button ref="stayButton" type="button" class="btn btn-ghost" @click="showExitModal = false">Seguir con el examen</button>
          <button type="button" class="btn btn-danger" @click="confirmExit">Salir sin guardar</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { logger } from '@/utils/logger'
import { ref, computed, watch, onUnmounted, nextTick } from 'vue'
import {
  ClockIcon,
  CheckCircleIcon,
  XCircleIcon,
  LightBulbIcon
} from '@heroicons/vue/24/outline'
import type { Exam, ExamQuestion, ExamResult } from '@/composables/useStudyMode'

// Props
interface Props {
  exam: Exam | null
  loading?: boolean
  preloadedResult?: ExamResult | null
}

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  preloadedResult: null
})

// Emits
const emit = defineEmits<{
  'submit-exam': [answers: Record<number, string | string[]>]
  'close-exam': []
}>()

// Estado
const answers = ref<Record<number, string | string[]>>({})
const showResults = ref(false)
const examResult = ref<ExamResult | null>(null)
const isTimerActive = ref(false)
const timeRemaining = ref(0)
const showExitModal = ref(false)
const stayButton = ref<HTMLButtonElement | null>(null)
const cachedExam = ref<Exam | null>(null) // Guardar examen para mostrar resultados
let timerInterval: number | null = null

// Labels
const difficultyLabels: Record<string, string> = {
  easy: 'Fácil',
  medium: 'Media',
  hard: 'Difícil'
}

// Computed
const answeredCount = computed(() => Object.keys(answers.value).length)

const progressPercentage = computed(() => {
  if (!props.exam) return 0
  return (answeredCount.value / props.exam.questions.length) * 100
})

const canSubmit = computed(() => {
  if (!props.exam) return false
  return answeredCount.value === props.exam.questions.length
})

// Watchers
watch(() => props.exam, (newExam, oldExam) => {
  // Si el examen se vuelve null, limpiar todo
  if (!newExam && oldExam) {
    logger.debug('Examen eliminado, limpiando estado')
    resetExam()
    cachedExam.value = null
    showExitModal.value = false
    return
  }
  
  if (newExam && newExam !== oldExam) {
    // Guardar copia del examen solo si es diferente
    cachedExam.value = JSON.parse(JSON.stringify(newExam))
    
    // Solo resetear si no estamos mostrando resultados precargados
    if (!props.preloadedResult) {
      resetExam()
    }
    
    // Si hay un resultado precargado, mostrarlo directamente
    if (props.preloadedResult) {
      showResults.value = true
      examResult.value = props.preloadedResult
    } else if (newExam.timeLimit) {
      startTimer(newExam.timeLimit * 60) // Convertir minutos a segundos
    }
  }
// El componente puede montarse con el examen ya cargado
}, { immediate: true })

// Watcher para el resultado precargado
watch(() => props.preloadedResult, (newResult, oldResult) => {
  // Si el resultado se vuelve null, limpiar
  if (!newResult && oldResult) {
    logger.debug('Resultado precargado eliminado, limpiando')
    resetExam()
    cachedExam.value = null
    return
  }
  
  if (newResult && newResult !== oldResult) {
    // Guardar copia del examen antes de mostrar resultados
    if (props.exam) {
      cachedExam.value = JSON.parse(JSON.stringify(props.exam))
    }
    showResults.value = true
    examResult.value = newResult
  }
})

// Funciones
function resetExam() {
  answers.value = {}
  showResults.value = false
  examResult.value = null
  stopTimer()
}

function startTimer(seconds: number) {
  timeRemaining.value = seconds
  isTimerActive.value = true
  
  timerInterval = window.setInterval(() => {
    if (timeRemaining.value > 0) {
      timeRemaining.value--
    } else {
      stopTimer()
      autoSubmitExam()
    }
  }, 1000)
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval)
    timerInterval = null
  }
  isTimerActive.value = false
}

// Al acabarse el tiempo se envía lo que haya, aunque falten respuestas
function autoSubmitExam() {
  submitExam(true)
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

function submitExam(force = false) {
  if (!props.exam || (!canSubmit.value && !force)) return
  
  stopTimer()
  emit('submit-exam', answers.value)
  
  // Simular resultados (en producción vendrían del composable)
  setTimeout(() => {
    showResults.value = true
    // En producción, los resultados vendrían del emit
  }, 500)
}

function handleClose() {
  logger.debug('handleClose llamado', {
    showResults: showResults.value,
    answersCount: Object.keys(answers.value).length,
    showExitModal: showExitModal.value
  })
  
  // Si hay resultados (examen completado o viendo histórico), cerrar directamente
  if (showResults.value) {
    logger.debug('Cerrando con resultados')
    stopTimer()
    emit('close-exam')
    return
  }
  
  // Si hay respuestas en progreso, mostrar modal de confirmación
  if (Object.keys(answers.value).length > 0) {
    showExitModal.value = true
    nextTick(() => stayButton.value?.focus())
    return
  }
  
  // Si no hay respuestas, cerrar directamente
  logger.debug('Cerrando sin respuestas')
  stopTimer()
  emit('close-exam')
}

function confirmExit() {
  showExitModal.value = false
  stopTimer()
  emit('close-exam')
}

function getQuestion(questionId: number): ExamQuestion | null {
  // Usar el examen en caché si estamos mostrando resultados
  const examToUse = cachedExam.value || props.exam
  if (!examToUse || !examToUse.questions) return null
  return examToUse.questions.find(q => q.id === questionId) || null
}

function formatAnswer(answer: string | string[]): string {
  if (Array.isArray(answer)) {
    return answer.join(', ')
  }
  if (answer === 'true') return 'Verdadero'
  if (answer === 'false') return 'Falso'
  return answer
}

function getScoreClass(percentage: number): string {
  if (percentage >= 90) return 'excellent'
  if (percentage >= 70) return 'good'
  if (percentage >= 50) return 'regular'
  return 'poor'
}

function getScoreLabel(percentage: number): string {
  if (percentage >= 90) return 'Excelente'
  if (percentage >= 70) return 'Bien hecho'
  if (percentage >= 50) return 'Casi: repasa los fallos'
  return 'Toca repasar'
}

// Cleanup
onUnmounted(() => {
  stopTimer()
  // Limpiar referencias para evitar memory leaks
  answers.value = {}
  examResult.value = null
  cachedExam.value = null
})
</script>

<style scoped>
.exam-generator {
  width: 100%;
}

/* ---------- Examen ---------- */

.exam-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.exam-title {
  font-size: 1.125rem;
  font-weight: 700;
  line-height: 1.3;
  text-wrap: balance;
}

.exam-meta {
  margin: 0.125rem 0 0;
  font-size: 0.875rem;
  color: var(--color-gray-600);
}

.exam-timer {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  flex-shrink: 0;
  padding: 0.25rem 0.5rem;
  border-radius: 9999px;
  background: var(--color-surface-muted);
  font-size: 0.875rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--color-gray-800);
}

.exam-timer.warning {
  background: var(--color-amber-wash);
  color: var(--color-amber-ink);
}

.timer-icon {
  width: 1rem;
  height: 1rem;
}

.exam-progress {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin: 1rem 0 1.25rem;
}

.progress-bar {
  flex: 1;
  height: 4px;
  border-radius: 9999px;
  background: var(--color-surface-muted);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: var(--color-accent-strong);
  transform-origin: left center;
  transition: transform 300ms cubic-bezier(0.16, 1, 0.3, 1);
}

.progress-text {
  flex-shrink: 0;
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  color: var(--color-gray-600);
}

.questions {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.question fieldset {
  border: 1px solid var(--color-line);
  border-radius: 12px;
  background: var(--color-surface);
  padding: 0.875rem 1rem 1rem;
  min-width: 0;
}

.question-text {
  float: left;
  width: 100%;
  padding: 0;
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.45;
  color: var(--color-gray-900);
}

.question-num {
  font-variant-numeric: tabular-nums;
  color: var(--color-gray-600);
}

.question-meta {
  clear: both;
  margin: 0.25rem 0 0.75rem;
  padding-top: 0.25rem;
  font-size: 0.75rem;
  color: var(--color-gray-600);
}

.options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  gap: 0.375rem;
}

.options-two {
  flex-direction: row;
}

.options-two .option {
  flex: 1;
}

.option {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  padding: 0.5625rem 0.75rem;
  border: 1px solid var(--color-gray-300);
  border-radius: 8px;
  cursor: pointer;
  transition: border-color var(--transition-fast), background var(--transition-fast);
}

.option:hover {
  border-color: var(--color-gray-400);
}

.option.chosen {
  border-color: var(--color-accent-tint);
  background: var(--color-accent-wash);
}

.option-input {
  width: 1rem;
  height: 1rem;
  flex-shrink: 0;
  margin: 0;
  accent-color: var(--color-accent-strong);
}

.option-input:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.option-label {
  font-size: 0.875rem;
  line-height: 1.45;
  color: var(--color-gray-800);
}

.option.chosen .option-label {
  font-weight: 600;
  color: var(--color-accent-ink);
}

.answer-input {
  width: 100%;
  padding: 0.5625rem 0.75rem;
  border: 1px solid var(--color-gray-300);
  border-radius: 8px;
  font: inherit;
  font-size: 1rem;
  color: var(--color-gray-900);
  background: var(--color-surface);
}

.answer-input::placeholder {
  color: var(--color-gray-500);
}

.answer-input:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 1px;
}

.answer-essay {
  resize: vertical;
  min-height: 7rem;
  line-height: 1.55;
}

.exam-actions {
  position: sticky;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.75rem;
  margin-top: 1rem;
  padding: 0.75rem 0;
  background: linear-gradient(to bottom, transparent, var(--color-gray-50) 30%);
}

.exam-actions .btn-ghost {
  margin-right: auto;
}

.submit-hint {
  font-size: 0.875rem;
  color: var(--color-gray-600);
}

/* ---------- Botones ---------- */

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  padding: 0.5625rem 1rem;
  border: 1px solid transparent;
  border-radius: 8px;
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background var(--transition-fast), color var(--transition-fast);
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.btn-primary {
  background: var(--color-accent-wash);
  color: var(--color-accent-ink);
  border: 1px solid var(--color-accent-tint);
}

.btn-primary:hover:not(:disabled) {
  background: var(--color-accent-hover);
}

.btn-ghost {
  background: transparent;
  color: var(--color-gray-700);
}

.btn-ghost:hover {
  background: var(--color-surface-muted);
}

.btn-danger {
  background: var(--color-error-deep);
  color: #fff;
}

.btn-danger:hover {
  background: var(--color-error-fill);
}

.btn-icon {
  width: 1.125rem;
  height: 1.125rem;
}

.spinner-sm,
.spinner-lg {
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.spinner-sm {
  width: 1rem;
  height: 1rem;
  border: 2px solid rgba(255, 255, 255, 0.4);
  border-top-color: #fff;
}

.spinner-lg {
  width: 1.75rem;
  height: 1.75rem;
  border: 3px solid var(--color-accent-wash);
  border-top-color: var(--color-accent);
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* ---------- Resultados ---------- */

.score {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1rem 1.125rem;
  border-radius: 12px;
  border: 1px solid;
}

.score.excellent,
.score.good {
  background: var(--color-success-wash);
  border-color: var(--color-success-tint);
  color: var(--color-success-ink);
}

.score.regular {
  background: var(--color-amber-wash);
  border-color: var(--color-amber-tint);
  color: var(--color-amber-ink);
}

.score.poor {
  background: var(--color-error-wash);
  border-color: var(--color-error-tint);
  color: var(--color-error-ink);
}

.score-number {
  font-size: 3rem;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}

.score-number small {
  font-size: 1.25rem;
  font-weight: 700;
  margin-left: 0.125rem;
}

.score-text {
  display: flex;
  flex-direction: column;
}

.score-label {
  font-size: 1rem;
  font-weight: 700;
}

.score-detail {
  font-size: 0.875rem;
}

.review-title {
  margin: 1.5rem 0 0.625rem;
  font-size: 1rem;
  font-weight: 700;
}

.review {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
}

.review-item {
  padding: 0.875rem 1rem;
  border: 1px solid var(--color-line);
  border-radius: 12px;
  background: var(--color-surface);
}

.review-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.review-num {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--color-gray-600);
}

.review-status {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.125rem 0.4375rem;
  border-radius: 9999px;
  font-size: 0.75rem;
  font-weight: 600;
}

.correct .review-status {
  background: var(--color-success-wash);
  color: var(--color-success-ink);
}

.incorrect .review-status {
  background: var(--color-error-wash);
  color: var(--color-error-ink);
}

.status-icon {
  width: 0.875rem;
  height: 0.875rem;
}

.review-question {
  margin: 0.375rem 0 0.5rem;
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.45;
  color: var(--color-gray-900);
}

.review-answers {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: 0.875rem;
}

.review-answers div {
  display: flex;
  gap: 0.5rem;
}

.review-answers dt {
  flex-shrink: 0;
  width: 6.5rem;
  color: var(--color-gray-600);
}

.review-answers dd {
  margin: 0;
  color: var(--color-gray-800);
}

.review-answers dd.right {
  font-weight: 600;
  color: var(--color-success-ink);
}

.review-why {
  display: flex;
  gap: 0.5rem;
  margin: 0.625rem 0 0;
  padding: 0.5rem 0.625rem;
  border-radius: 8px;
  background: var(--color-gray-50);
  font-size: 0.875rem;
  line-height: 1.55;
  color: var(--color-gray-700);
}

.why-icon {
  width: 1rem;
  height: 1rem;
  flex-shrink: 0;
  margin-top: 0.125rem;
  color: var(--color-amber-ink);
}

/* ---------- Estados ---------- */

.loading-state,
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  padding: 3rem 1rem;
  text-align: center;
}

.loading-state p,
.empty-state p {
  margin: 0;
  font-size: 1rem;
  color: var(--color-gray-600);
}

/* ---------- Confirmación ---------- */

.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: grid;
  place-items: center;
  padding: 1rem;
  padding-top: max(1rem, var(--safe-top));
  background: rgba(26, 28, 29, 0.45);
}

.modal {
  width: min(26rem, 100%);
  padding: 1.25rem 1.25rem 1rem;
  border-radius: 12px;
  background: var(--color-surface);
  box-shadow: 0 20px 40px -12px rgba(26, 28, 29, 0.35);
}

.modal-title {
  font-size: 1.125rem;
  font-weight: 700;
}

.modal-text {
  margin: 0.5rem 0 1.25rem;
  font-size: 1rem;
  line-height: 1.55;
  color: var(--color-gray-700);
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 0.5rem;
}

@media (max-width: 480px) {
  .options-two {
    flex-direction: column;
  }

  .review-answers div {
    flex-direction: column;
    gap: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .spinner-sm,
  .spinner-lg {
    animation: none;
  }

  .progress-fill {
    transition: none;
  }
}
</style>
