<template>
  <div class="tutor-container">
    <!-- Botón flotante para abrir/cerrar -->
    <button 
      v-if="!isOpen" 
      @click="togglePanel" 
      class="tutor-button"
      aria-label="Abrir tutor IA"
    >
      <AcademicCapIcon class="icon" />
    </button>

    <!-- Panel del tutor -->
    <transition name="slide-up">
      <div v-if="isOpen" class="tutor-panel">
        <!-- Header -->
        <div class="tutor-header">
          <div class="header-content">
            <div class="tutor-avatar">🎓</div>
            <div>
              <h3>Tutor con IA</h3>
              <p class="status">
                <span class="status-dot"></span>
                {{ loading ? 'Pensando...' : 'Listo para ayudar' }}
              </p>
            </div>
          </div>
          <button @click="togglePanel" class="close-button">
            <XMarkIcon class="icon" />
          </button>
        </div>

        <!-- Selección de tarea -->
        <div class="task-selector" v-if="!selectedTask">
          <label class="selector-label">
            <BookOpenIcon class="label-icon" />
            Selecciona una tarea para estudiar
          </label>
          <select 
            v-model="taskId" 
            @change="loadTask"
            class="task-select"
          >
            <option value="">Elige una tarea...</option>
            <option 
              v-for="task in availableTasks" 
              :key="task.id" 
              :value="task.id"
            >
              {{ task.title }}
            </option>
          </select>
        </div>

        <!-- Tarea seleccionada -->
        <div v-if="selectedTask" class="selected-task">
          <div class="task-header">
            <h4 class="task-title">{{ selectedTask.title }}</h4>
            <button @click="clearTask" class="change-task-btn">
              <ArrowPathIcon class="icon-sm" />
              Cambiar
            </button>
          </div>
          <p v-if="selectedTask.description" class="task-description">
            {{ selectedTask.description }}
          </p>
        </div>

        <!-- Botones de acción -->
        <div v-if="selectedTask" class="action-grid">
          <button 
            @click="goToExplanationPage" 
            :disabled="loading"
            class="action-card"
          >
            <LightBulbIcon class="card-icon" />
            <span class="card-title">Explicar concepto</span>
            <span class="card-desc">Abrir en página completa</span>
          </button>

          <button 
            @click="requestStudyTips" 
            :disabled="loading"
            class="action-card"
          >
            <SparklesIcon class="card-icon" />
            <span class="card-title">Tips de estudio</span>
            <span class="card-desc">Estrategias personalizadas</span>
          </button>

          <button 
            @click="requestResources" 
            :disabled="loading"
            class="action-card"
          >
            <GlobeAltIcon class="card-icon" />
            <span class="card-title">Recursos</span>
            <span class="card-desc">Videos, artículos, cursos</span>
          </button>

          <button 
            @click="requestFlashcards" 
            :disabled="loading"
            class="action-card"
          >
            <RectangleStackIcon class="card-icon" />
            <span class="card-title">Flashcards</span>
            <span class="card-desc">Tarjetas de memorización</span>
          </button>

          <button 
            @click="requestStudyTechniques" 
            :disabled="loading"
            class="action-card"
          >
            <ClockIcon class="card-icon" />
            <span class="card-title">Técnicas</span>
            <span class="card-desc">Pomodoro, active recall...</span>
          </button>
        </div>

        <!-- Área de contenido -->
        <div v-if="currentContent" class="content-area">
          <div class="content-header">
            <component :is="getActionIcon(currentAction)" class="content-icon" />
            <h4>{{ getActionTitle(currentAction) }}</h4>
          </div>

          <!-- Tips de estudio -->
          <div v-if="currentAction === 'tips'" class="content-body">
            <ul class="tips-list">
              <li v-for="(tip, index) in currentContent.tips" :key="index" class="tip-item">
                <CheckCircleIcon class="tip-icon" />
                <span>{{ tip }}</span>
              </li>
            </ul>
          </div>

          <!-- Recursos -->
          <div v-else-if="currentAction === 'resources'" class="content-body">
            <div 
              v-for="(resource, index) in currentContent.resources" 
              :key="index" 
              class="resource-card"
            >
              <div class="resource-header">
                <component :is="getResourceIcon(resource.type)" class="resource-icon" />
                <div class="resource-info">
                  <h5 class="resource-title">{{ resource.title }}</h5>
                  <span class="resource-type">{{ resource.type }}</span>
                </div>
              </div>
              <p class="resource-description">{{ resource.description }}</p>
              <a 
                :href="resource.url" 
                target="_blank" 
                rel="noopener noreferrer"
                class="resource-link"
              >
                <ArrowTopRightOnSquareIcon class="icon-sm" />
                Abrir recurso
              </a>
            </div>
          </div>

          <!-- Flashcards -->
          <div v-else-if="currentAction === 'flashcards'" class="content-body">
            <div class="flashcard-container">
              <div 
                v-for="(card, index) in currentContent.flashcards" 
                :key="index"
                class="flashcard"
                :class="{ 'flipped': flippedCards.includes(index) }"
                @click="toggleCard(index)"
              >
                <div class="flashcard-inner">
                  <div class="flashcard-front">
                    <div class="card-label">Pregunta {{ index + 1 }}</div>
                    <p class="card-text">{{ card.front }}</p>
                    <div class="card-hint">👆 Toca para ver respuesta</div>
                  </div>
                  <div class="flashcard-back">
                    <div class="card-label">Respuesta {{ index + 1 }}</div>
                    <p class="card-text">{{ card.back }}</p>
                    <div 
                      class="difficulty-badge"
                      :class="`difficulty-${card.difficulty}`"
                    >
                      {{ card.difficulty }}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Técnicas de estudio -->
          <div v-else-if="currentAction === 'study_techniques'" class="content-body">
            <div class="study-plan">
              <h5 class="plan-title">{{ currentContent.study_plan.technique }}</h5>
              <p class="plan-description">{{ currentContent.study_plan.description }}</p>
              <div class="plan-duration">
                <ClockIcon class="icon-sm" />
                {{ currentContent.study_plan.duration }}
              </div>
              <ol class="plan-steps">
                <li 
                  v-for="(step, index) in currentContent.study_plan.steps" 
                  :key="index"
                  class="plan-step"
                >
                  <span class="step-number">{{ index + 1 }}</span>
                  <span class="step-text">{{ step }}</span>
                </li>
              </ol>
            </div>
          </div>

          <!-- Botón cerrar contenido -->
          <button @click="clearContent" class="close-content-btn">
            <XMarkIcon class="icon-sm" />
            Cerrar
          </button>
        </div>

        <!-- Error message -->
        <div v-if="error" class="error-message">
          <ExclamationTriangleIcon class="error-icon" />
          <p>{{ error }}</p>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useAITutor } from '@/composables/useAITutor';
import { useTodosStore } from '@/stores/todos';
import {
  AcademicCapIcon,
  XMarkIcon,
  BookOpenIcon,
  LightBulbIcon,
  SparklesIcon,
  GlobeAltIcon,
  RectangleStackIcon,
  ClockIcon,
  CheckCircleIcon,
  ArrowTopRightOnSquareIcon,
  ArrowPathIcon,
  ExclamationTriangleIcon,
  PlayCircleIcon,
  DocumentTextIcon,
  AcademicCapIcon as CourseIcon
} from '@heroicons/vue/24/outline';

const router = useRouter();
const todosStore = useTodosStore();
const { 
  getStudyTips, 
  getResources, 
  generateFlashcards,
  getStudyTechniques,
  loading, 
  error 
} = useAITutor();

const isOpen = ref(false);
const taskId = ref('');
const selectedTask = ref<any>(null);
const currentAction = ref<string>('');
const currentContent = ref<any>(null);
const flippedCards = ref<number[]>([]);

const availableTasks = computed(() => {
  return todosStore.todos.filter(todo => 
    todo.status === 'pending' || todo.status === 'in_progress'
  );
});

onMounted(() => {
  todosStore.fetchTodos();
});

function togglePanel() {
  isOpen.value = !isOpen.value;
  if (!isOpen.value) {
    clearContent();
  }
}

function loadTask() {
  if (taskId.value) {
    selectedTask.value = todosStore.todos.find(t => t.id === taskId.value);
  }
}

function clearTask() {
  taskId.value = '';
  selectedTask.value = null;
  clearContent();
}

function clearContent() {
  currentAction.value = '';
  currentContent.value = null;
  flippedCards.value = [];
}

function goToExplanationPage() {
  if (!taskId.value) return;
  
  router.push({
    name: 'concept-explanation',
    query: { taskId: taskId.value }
  });
}

async function requestStudyTips() {
  if (!taskId.value) return;
  
  currentAction.value = 'tips';
  const response = await getStudyTips(taskId.value);
  
  if (response?.success) {
    currentContent.value = response.content;
  }
}

async function requestResources() {
  if (!taskId.value) return;
  
  currentAction.value = 'resources';
  const response = await getResources(taskId.value);
  
  if (response?.success) {
    currentContent.value = response.content;
  }
}

async function requestFlashcards() {
  if (!taskId.value) return;
  
  currentAction.value = 'flashcards';
  const response = await generateFlashcards(taskId.value);
  
  if (response?.success) {
    currentContent.value = response.content;
    flippedCards.value = [];
  }
}

async function requestStudyTechniques() {
  if (!taskId.value) return;
  
  currentAction.value = 'study_techniques';
  const response = await getStudyTechniques(taskId.value);
  
  if (response?.success) {
    currentContent.value = response.content;
  }
}

function toggleCard(index: number) {
  const cardIndex = flippedCards.value.indexOf(index);
  if (cardIndex > -1) {
    flippedCards.value.splice(cardIndex, 1);
  } else {
    flippedCards.value.push(index);
  }
}

function getActionIcon(action: string) {
  const icons: Record<string, any> = {
    explain: LightBulbIcon,
    tips: SparklesIcon,
    resources: GlobeAltIcon,
    flashcards: RectangleStackIcon,
    study_techniques: ClockIcon
  };
  return icons[action] || BookOpenIcon;
}

function getActionTitle(action: string) {
  const titles: Record<string, string> = {
    explain: 'Explicación del concepto',
    tips: 'Tips de estudio',
    resources: 'Recursos recomendados',
    flashcards: 'Flashcards para memorizar',
    study_techniques: 'Técnicas de estudio'
  };
  return titles[action] || 'Contenido';
}

function getResourceIcon(type: string) {
  const icons: Record<string, any> = {
    video: PlayCircleIcon,
    article: DocumentTextIcon,
    course: CourseIcon,
    tool: GlobeAltIcon
  };
  return icons[type] || DocumentTextIcon;
}
</script>

<style scoped>
.tutor-container {
  position: fixed;
  bottom: 100px;
  right: 20px;
  z-index: 1000;
}

/* Botón flotante */
.tutor-button {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-sandy) 100%);
  border: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 20px rgba(240, 101, 67, 0.4);
  transition: transform 0.3s ease, box-shadow 0.3s ease;
}

.tutor-button:hover {
  transform: scale(1.1);
  box-shadow: 0 6px 25px rgba(240, 101, 67, 0.6);
}

.tutor-button .icon {
  width: 28px;
  height: 28px;
  color: white;
}

/* Panel del tutor */
.tutor-panel {
  width: 450px;
  max-height: 700px;
  background: white;
  border-radius: 16px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* Header */
.tutor-header {
  padding: 20px;
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-sandy) 100%);
  color: var(--color-gray-900);
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.header-content {
  display: flex;
  gap: 12px;
  align-items: center;
}

.tutor-avatar {
  font-size: 2rem;
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.2);
  border-radius: 50%;
}

.tutor-header h3 {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 600;
}

.status {
  margin: 4px 0 0;
  font-size: 0.75rem;
  opacity: 0.9;
  display: flex;
  align-items: center;
  gap: 6px;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-success);
  animation: pulse 2s infinite;
}

@keyframes pulse {
  0%, 100% {
    opacity: 1;
  }
  50% {
    opacity: 0.5;
  }
}

.close-button {
  background: rgba(255, 255, 255, 0.2);
  border: none;
  border-radius: 8px;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.2s;
}

.close-button:hover {
  background: rgba(255, 255, 255, 0.3);
}

.close-button .icon {
  width: 20px;
  height: 20px;
  color: white;
}

/* Selector de tarea */
.task-selector {
  padding: 20px;
  border-bottom: 1px solid var(--color-line);
}

.selector-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--color-gray-700);
  margin-bottom: 8px;
}

.label-icon {
  width: 18px;
  height: 18px;
  color: var(--color-primary-ink);
}

.task-select {
  width: 100%;
  padding: 10px 12px;
  border: 2px solid var(--color-line);
  border-radius: 8px;
  font-size: 0.875rem;
  transition: border-color 0.2s;
  cursor: pointer;
}

.task-select:focus {
  outline: none;
  border-color: var(--color-primary);
}

/* Tarea seleccionada */
.selected-task {
  padding: 16px 20px;
  background: var(--color-gray-50);
  border-bottom: 1px solid var(--color-line);
}

.task-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.task-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
  color: var(--color-gray-900);
}

.change-task-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  background: white;
  border: 1px solid var(--color-gray-300);
  border-radius: 6px;
  font-size: 0.75rem;
  color: var(--color-gray-500);
  cursor: pointer;
  transition: all 0.2s;
}

.change-task-btn:hover {
  border-color: var(--color-primary);
  color: var(--color-primary-ink);
}

.task-description {
  margin: 0;
  font-size: 0.875rem;
  color: var(--color-gray-500);
  line-height: 1.5;
}

/* Grid de acciones */
.action-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  padding: 20px;
  max-height: 300px;
  overflow-y: auto;
}

.action-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 16px;
  background: white;
  border: 2px solid var(--color-line);
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.2s;
  text-align: center;
}

.action-card:hover:not(:disabled) {
  border-color: var(--color-primary);
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(240, 101, 67, 0.2);
}

.action-card:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.action-card.active {
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-sandy) 100%);
  border-color: var(--color-primary);
  color: var(--color-gray-900);
}

.card-icon {
  width: 32px;
  height: 32px;
  color: var(--color-primary-ink);
  margin-bottom: 8px;
}

.action-card.active .card-icon {
  color: var(--color-gray-900);
}

.card-title {
  font-size: 0.875rem;
  font-weight: 600;
  margin-bottom: 4px;
  display: block;
}

.card-desc {
  font-size: 0.75rem;
  color: var(--color-gray-500);
  display: block;
}

.action-card.active .card-desc {
  color: var(--color-onyx);
}

/* Área de contenido */
.content-area {
  padding: 20px;
  max-height: 400px;
  overflow-y: auto;
  border-top: 1px solid var(--color-line);
}

.content-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
}

.content-icon {
  width: 24px;
  height: 24px;
  color: var(--color-primary-ink);
}

.content-header h4 {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
  color: var(--color-gray-900);
}

.content-body {
  margin-bottom: 16px;
}

/* Explicación */
.explanation-text {
  margin: 0 0 16px;
  font-size: 0.875rem;
  line-height: 1.6;
  color: var(--color-gray-700);
}

.audio-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-sandy) 100%);
  border: none;
  border-radius: 8px;
  color: var(--color-gray-900);
  font-size: 0.875rem;
  cursor: pointer;
  transition: transform 0.2s;
}

.audio-btn:hover:not(:disabled) {
  transform: scale(1.02);
}

.audio-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Tips */
.tips-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.tip-item {
  display: flex;
  gap: 10px;
  align-items: start;
  padding: 12px;
  margin-bottom: 8px;
  background: var(--color-gray-50);
  border-radius: 8px;
  font-size: 0.875rem;
  line-height: 1.5;
  color: var(--color-gray-700);
}

.tip-icon {
  width: 20px;
  height: 20px;
  color: var(--color-success);
  flex-shrink: 0;
  margin-top: 2px;
}

/* Recursos */
.resource-card {
  padding: 16px;
  background: var(--color-gray-50);
  border-radius: 12px;
  margin-bottom: 12px;
}

.resource-header {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 8px;
}

.resource-icon {
  width: 24px;
  height: 24px;
  color: var(--color-primary-ink);
}

.resource-info {
  flex: 1;
}

.resource-title {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-gray-900);
}

.resource-type {
  font-size: 0.75rem;
  color: var(--color-gray-500);
  text-transform: uppercase;
}

.resource-description {
  margin: 0 0 12px;
  font-size: 0.875rem;
  color: var(--color-gray-700);
  line-height: 1.5;
}

.resource-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  background: white;
  border: 1px solid var(--color-gray-300);
  border-radius: 6px;
  font-size: 0.875rem;
  color: var(--color-primary-ink);
  text-decoration: none;
  transition: all 0.2s;
}

.resource-link:hover {
  border-color: var(--color-primary);
  background: var(--color-primary-strong);
  color: white;
}

/* Flashcards */
.flashcard-container {
  display: grid;
  gap: 16px;
}

.flashcard {
  perspective: 1000px;
  cursor: pointer;
  height: 200px;
}

.flashcard-inner {
  position: relative;
  width: 100%;
  height: 100%;
  transition: transform 0.6s;
  transform-style: preserve-3d;
}

.flashcard.flipped .flashcard-inner {
  transform: rotateY(180deg);
}

.flashcard-front,
.flashcard-back {
  position: absolute;
  width: 100%;
  height: 100%;
  backface-visibility: hidden;
  display: flex;
  flex-direction: column;
  padding: 20px;
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

.flashcard-front {
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-sandy) 100%);
  color: var(--color-gray-900);
}

.flashcard-back {
  background: white;
  border: 2px solid var(--color-line);
  transform: rotateY(180deg);
}

.card-label {
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  opacity: 0.8;
  margin-bottom: 12px;
}

.flashcard-back .card-label {
  color: var(--color-primary-ink);
}

.card-text {
  flex: 1;
  margin: 0;
  font-size: 1rem;
  line-height: 1.5;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
}

.flashcard-back .card-text {
  color: var(--color-gray-900);
}

.card-hint {
  font-size: 0.75rem;
  opacity: 0.8;
  text-align: center;
}

.difficulty-badge {
  padding: 4px 12px;
  border-radius: 12px;
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  text-align: center;
}

.difficulty-easy {
  background: var(--color-success-wash);
  color: var(--color-success-ink);
}

.difficulty-medium {
  background: var(--color-amber-wash);
  color: var(--color-amber-ink);
}

.difficulty-hard {
  background: var(--color-error-wash);
  color: var(--color-error-ink);
}

/* Plan de estudio */
.study-plan {
  padding: 16px;
  background: var(--color-gray-50);
  border-radius: 12px;
}

.plan-title {
  margin: 0 0 8px;
  font-size: 1rem;
  font-weight: 600;
  color: var(--color-gray-900);
}

.plan-description {
  margin: 0 0 12px;
  font-size: 0.875rem;
  color: var(--color-gray-700);
  line-height: 1.5;
}

.plan-duration {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  background: white;
  border-radius: 6px;
  font-size: 0.875rem;
  color: var(--color-primary-ink);
  font-weight: 500;
  margin-bottom: 16px;
}

.plan-steps {
  list-style: none;
  padding: 0;
  margin: 0;
}

.plan-step {
  display: flex;
  gap: 12px;
  align-items: start;
  padding: 12px;
  margin-bottom: 8px;
  background: white;
  border-radius: 8px;
  font-size: 0.875rem;
  line-height: 1.5;
}

.step-number {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-sandy) 100%);
  color: var(--color-gray-900);
  border-radius: 50%;
  font-size: 0.75rem;
  font-weight: 600;
  flex-shrink: 0;
}

.step-text {
  color: var(--color-gray-700);
  flex: 1;
}

/* Botones */
.close-content-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  padding: 10px;
  background: var(--color-surface-muted);
  border: none;
  border-radius: 8px;
  color: var(--color-gray-500);
  font-size: 0.875rem;
  cursor: pointer;
  transition: background 0.2s;
}

.close-content-btn:hover {
  background: var(--color-line);
}

.icon-sm {
  width: 16px;
  height: 16px;
}

/* Error */
.error-message {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 20px;
  background: var(--color-error-wash);
  border-top: 1px solid var(--color-error-tint);
  color: var(--color-error-ink);
  font-size: 0.875rem;
}

.error-icon {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
}

/* Animaciones */
.slide-up-enter-active,
.slide-up-leave-active {
  transition: all 0.3s ease;
}

.slide-up-enter-from {
  transform: translateY(20px);
  opacity: 0;
}

.slide-up-leave-to {
  transform: translateY(20px);
  opacity: 0;
}

/* Responsive */
@media (max-width: 768px) {
  .tutor-panel {
    width: calc(100vw - 40px);
    max-height: calc(100vh - 100px);
  }

  .action-grid {
    grid-template-columns: 1fr;
  }
}

/* Scrollbar personalizado */
.content-area::-webkit-scrollbar,
.action-grid::-webkit-scrollbar {
  width: 6px;
}

.content-area::-webkit-scrollbar-track,
.action-grid::-webkit-scrollbar-track {
  background: var(--color-surface-muted);
  border-radius: 8px;
}

.content-area::-webkit-scrollbar-thumb,
.action-grid::-webkit-scrollbar-thumb {
  background: var(--color-gray-300);
  border-radius: 8px;
}

.content-area::-webkit-scrollbar-thumb:hover,
.action-grid::-webkit-scrollbar-thumb:hover {
  background: var(--color-gray-400);
}
</style>
