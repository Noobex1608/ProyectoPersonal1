<template>
  <div class="concept-explanation-view">
    <div class="page-header">
      <button @click="goBack" class="back-button">
        <ArrowLeftIcon class="icon" />
        Volver
      </button>
      <h1 class="page-title">Explicación de Conceptos</h1>
    </div>

    <div class="content-container">
      <!-- Selección de tarea si no hay taskId en la ruta -->
      <div v-if="!selectedTask" class="task-selector-section">
        <div class="selector-card">
          <BookOpenIcon class="selector-icon" />
          <h2>Selecciona una tarea para estudiar</h2>
          <p class="selector-description">
            Elige la tarea sobre la que necesitas una explicación detallada del concepto
          </p>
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
      </div>

      <!-- Tarea seleccionada y contenido -->
      <div v-else class="main-content">
        <!-- Card de tarea -->
        <div class="task-card">
          <div class="task-card-header">
            <div class="task-icon">📚</div>
            <div class="task-info">
              <h2 class="task-title">{{ selectedTask.title }}</h2>
              <p v-if="selectedTask.description" class="task-description">
                {{ selectedTask.description }}
              </p>
            </div>
            <button @click="clearTask" class="change-task-button">
              <ArrowPathIcon class="icon" />
              Cambiar tarea
            </button>
          </div>
        </div>

        <!-- Área de explicación -->
        <div class="explanation-section">
          <div v-if="loading" class="loading-state">
            <div class="spinner"></div>
            <p>El tutor está preparando la explicación...</p>
          </div>

          <div v-else-if="errorInfo" class="error-state" :class="`is-${errorInfo.kind}`" role="alert">
            <ExclamationTriangleIcon class="error-icon" aria-hidden="true" />
            <h3>{{ errorInfo.title }}</h3>
            <p>{{ errorInfo.message }}</p>
            <button v-if="errorInfo.retryable" type="button" @click="requestExplanation" class="retry-button">
              <ArrowPathIcon class="icon" />
              Intentar de nuevo
            </button>
          </div>

          <div v-else-if="explanation" class="explanation-content">
            <div class="explanation-header">
              <LightBulbIcon class="header-icon" />
              <h3>Explicación del Concepto</h3>
            </div>
            <div class="explanation-body">
              <p v-html="formatExplanation(explanation)"></p>
            </div>
            <div class="explanation-actions">
              <button @click="requestExplanation" class="action-button secondary">
                <ArrowPathIcon class="icon" />
                Generar nueva explicación
              </button>
              <button @click="copyToClipboard" class="action-button secondary">
                <DocumentDuplicateIcon class="icon" />
                Copiar al portapapeles
              </button>
            </div>
          </div>

          <div v-else class="empty-state">
            <LightBulbIcon class="empty-icon" />
            <h3>¡Comencemos!</h3>
            <p>Solicita una explicación detallada del concepto relacionado con esta tarea</p>
            <button @click="requestExplanation" class="request-button">
              <SparklesIcon class="icon" />
              Obtener explicación
            </button>
          </div>
        </div>

        <!-- Sección de acciones rápidas -->
        <div v-if="explanation" class="quick-actions">
          <h4>¿Qué más puedo hacer?</h4>
          <div class="actions-grid">
            <router-link to="/todos" class="quick-action-card">
              <CheckCircleIcon class="action-icon" />
              <span>Ver todas las tareas</span>
            </router-link>
            <button @click="goBack" class="quick-action-card">
              <AcademicCapIcon class="action-icon" />
              <span>Volver al tutor</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { escapeHtml } from '../utils/html';
import { useRoute, useRouter } from 'vue-router';
import { useAITutor } from '@/composables/useAITutor';
import { useTodosStore } from '@/stores/todos';
import { useToast } from '@/composables/useToast';
import {
  ArrowLeftIcon,
  BookOpenIcon,
  LightBulbIcon,
  ArrowPathIcon,
  ExclamationTriangleIcon,
  SparklesIcon,
  CheckCircleIcon,
  AcademicCapIcon,
  DocumentDuplicateIcon
} from '@heroicons/vue/24/outline';

const route = useRoute();
const router = useRouter();
const todosStore = useTodosStore();
const { explainConcept, loading, errorInfo } = useAITutor();
const { success: showSuccess, error: showError } = useToast();

const taskId = ref('');
const selectedTask = ref<any>(null);
const explanation = ref('');

const availableTasks = computed(() => {
  return todosStore.todos.filter(todo => 
    todo.status === 'pending' || todo.status === 'in_progress'
  );
});

onMounted(async () => {
  await todosStore.fetchTodos();
  
  // Si viene un taskId en la query, cargar la tarea
  if (route.query.taskId) {
    taskId.value = route.query.taskId as string;
    loadTask();
    await requestExplanation();
  }
});

function loadTask() {
  if (taskId.value) {
    selectedTask.value = todosStore.todos.find(t => t.id === taskId.value);
  }
}

function clearTask() {
  taskId.value = '';
  selectedTask.value = null;
  explanation.value = '';
  router.replace({ query: {} });
}

async function requestExplanation() {
  if (!taskId.value) return;
  
  explanation.value = '';
  const response = await explainConcept(taskId.value);
  
  if (response?.success && response.content?.explanation) {
    explanation.value = response.content.explanation;
  }
}

function formatExplanation(text: string) {
  // Convertir saltos de línea en párrafos
  return escapeHtml(text)
    .split('\n\n')
    .map(paragraph => `<p>${paragraph.replace(/\n/g, '<br>')}</p>`)
    .join('');
}

function copyToClipboard() {
  if (!explanation.value) return;
  
  navigator.clipboard.writeText(explanation.value)
    .then(() => {
      showSuccess('Explicación copiada al portapapeles');
    })
    .catch(() => {
      showError('Error al copiar al portapapeles');
    });
}

function goBack() {
  router.back();
}
</script>

<style scoped>
.concept-explanation-view {
  min-height: 100vh;
  background: linear-gradient(135deg, var(--color-primary-wash) 0%, var(--color-primary-wash) 100%);
  padding: 20px;
}

.page-header {
  max-width: 1200px;
  margin: 0 auto 30px;
  display: flex;
  align-items: center;
  gap: 20px;
}

.back-button {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 20px;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: 12px;
  cursor: pointer;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--color-gray-700);
  transition: all 0.2s;
}

.back-button:hover {
  background: var(--color-gray-50);
  border-color: var(--color-primary);
  color: var(--color-primary-ink);
}

.back-button .icon {
  width: 20px;
  height: 20px;
}

.page-title {
  font-size: 2rem;
  font-weight: 700;
  color: var(--color-primary-ink);
  margin: 0;
}

.content-container {
  max-width: 1200px;
  margin: 0 auto;
}

/* Task Selector Section */
.task-selector-section {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 500px;
}

.selector-card {
  background: var(--color-surface);
  border-radius: 16px;
  padding: 60px;
  text-align: center;
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.1);
  max-width: 500px;
  width: 100%;
}

.selector-icon {
  width: 64px;
  height: 64px;
  color: var(--color-primary-ink);
  margin: 0 auto 20px;
}

.selector-card h2 {
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--color-gray-900);
  margin: 0 0 12px;
}

.selector-description {
  font-size: 1rem;
  color: var(--color-gray-500);
  margin: 0 0 30px;
  line-height: 1.6;
}

.task-select {
  width: 100%;
  padding: 14px 18px;
  font-size: 1rem;
  border: 2px solid var(--color-line);
  border-radius: 12px;
  background: var(--color-surface);
  cursor: pointer;
  transition: border-color 0.2s;
}

.task-select:focus {
  outline: none;
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px var(--color-primary-wash);
}

/* Main Content */
.main-content {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.task-card {
  background: var(--color-surface);
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
}

.task-card-header {
  display: flex;
  gap: 20px;
  align-items: flex-start;
}

.task-icon {
  font-size: 3rem;
  flex-shrink: 0;
}

.task-info {
  flex: 1;
}

.task-title {
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--color-gray-900);
  margin: 0 0 8px;
}

.task-description {
  font-size: 1rem;
  color: var(--color-gray-500);
  margin: 0;
  line-height: 1.6;
}

.change-task-button {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  background: var(--color-surface-muted);
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--color-gray-700);
  transition: background 0.2s;
}

.change-task-button:hover {
  background: var(--color-line);
}

.change-task-button .icon {
  width: 18px;
  height: 18px;
}

/* Explanation Section */
.explanation-section {
  background: var(--color-surface);
  border-radius: 16px;
  padding: 40px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
  min-height: 400px;
}

/* Loading State */
.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 400px;
  gap: 20px;
}

.spinner {
  width: 50px;
  height: 50px;
  border: 4px solid var(--color-line);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.loading-state p {
  font-size: 1rem;
  color: var(--color-gray-500);
  margin: 0;
}

/* Error State */
.error-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 400px;
  gap: 16px;
  text-align: center;
}

.error-icon {
  width: 64px;
  height: 64px;
  color: var(--color-error);
}

/* Límite diario o servicio saturado: no es un fallo de la app, se avisa en ámbar */
.error-state.is-limit .error-icon,
.error-state.is-busy .error-icon {
  color: var(--color-amber);
}

.error-state h3 {
  font-size: 1.25rem;
  font-weight: 600;
  color: var(--color-gray-900);
  margin: 0;
}

.error-state p {
  font-size: 1rem;
  color: var(--color-gray-500);
  margin: 0;
  max-width: 500px;
}

.retry-button {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 24px;
  background: var(--color-primary-strong);
  border: none;
  border-radius: 12px;
  color: white;
  font-size: 1rem;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.2s;
}

.retry-button:hover {
  background: var(--color-primary-deep);
}

.retry-button .icon {
  width: 20px;
  height: 20px;
}

/* Explanation Content */
.explanation-content {
  display: flex;
  flex-direction: column;
  gap: 30px;
}

.explanation-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 20px;
  border-bottom: 2px solid var(--color-line);
}

.header-icon {
  width: 32px;
  height: 32px;
  color: var(--color-primary-ink);
}

.explanation-header h3 {
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--color-gray-900);
  margin: 0;
}

.explanation-body {
  font-size: 1rem;
  line-height: 1.8;
  color: var(--color-gray-700);
}

.explanation-body :deep(p) {
  margin: 0 0 16px;
}

.explanation-body :deep(p:last-child) {
  margin: 0;
}

.explanation-actions {
  display: flex;
  gap: 12px;
  padding-top: 20px;
  border-top: 2px solid var(--color-line);
}

.action-button {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 20px;
  border: none;
  border-radius: 12px;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.action-button.secondary {
  background: var(--color-surface-muted);
  color: var(--color-gray-700);
}

.action-button.secondary:hover {
  background: var(--color-line);
}

.action-button .icon {
  width: 18px;
  height: 18px;
}

/* Empty State */
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 400px;
  gap: 20px;
  text-align: center;
}

.empty-icon {
  width: 80px;
  height: 80px;
  color: var(--color-primary-ink);
}

.empty-state h3 {
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--color-gray-900);
  margin: 0;
}

.empty-state p {
  font-size: 1rem;
  color: var(--color-gray-500);
  margin: 0;
  max-width: 500px;
}

.request-button {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 32px;
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-sandy) 100%);
  border: none;
  border-radius: 12px;
  color: var(--color-gray-900);
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 20px rgba(240, 101, 67, 0.3);
  transition: transform 0.2s, box-shadow 0.2s;
}

.request-button:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 25px rgba(240, 101, 67, 0.4);
}

.request-button .icon {
  width: 22px;
  height: 22px;
}

/* Quick Actions */
.quick-actions {
  background: var(--color-surface);
  border-radius: 16px;
  padding: 30px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
}

.quick-actions h4 {
  font-size: 1.125rem;
  font-weight: 600;
  color: var(--color-gray-900);
  margin: 0 0 20px;
}

.actions-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 16px;
}

.quick-action-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 20px;
  background: var(--color-gray-50);
  border: 2px solid var(--color-line);
  border-radius: 12px;
  text-decoration: none;
  color: var(--color-gray-700);
  font-size: 1rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.quick-action-card:hover {
  background: var(--color-surface-muted);
  border-color: var(--color-primary);
  color: var(--color-primary-ink);
}

.action-icon {
  width: 24px;
  height: 24px;
}

/* Responsive */
@media (max-width: 768px) {
  .concept-explanation-view {
    padding: 16px;
  }

  .page-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }

  .page-title {
    font-size: 1.5rem;
  }

  .selector-card {
    padding: 40px 30px;
  }

  .explanation-section {
    padding: 24px;
  }

  .task-card-header {
    flex-direction: column;
  }

  .actions-grid {
    grid-template-columns: 1fr;
  }
}
</style>
