<template>
  <div class="study-view">
    <NavBar />

    <!-- Cabecera de la mesa: qué se estudia y el pomodoro -->
    <header class="desk-head">
      <div class="head-title">
        <h1>Mesa de estudio</h1>
        <p class="head-context">
          <template v-if="selectedTodo">
            <span class="head-task">{{ selectedTodo.title }}</span>
            <span v-if="selectedTodo.category" class="head-sep">{{ selectedTodo.category.name }}</span>
            <span class="status-chip" :class="dueInfo(selectedTodo).tone">{{ dueInfo(selectedTodo).long }}</span>
          </template>
          <template v-else-if="selectedId === OTHER">
            <span class="head-task">Otro tema</span>
            <span class="head-sep">Sin entrega asociada</span>
          </template>
          <template v-else>Elige una entrega para empezar</template>
        </p>
      </div>

      <StudyPomodoro :label="selectedTodo?.title ?? null" />
    </header>

    <!-- Móvil: una columna de trabajo a la vez -->
    <div class="pane-switch" role="tablist" aria-label="Columna visible">
      <button
        type="button"
        role="tab"
        :aria-selected="mobilePane === 'material'"
        :class="['pane-tab', { active: mobilePane === 'material' }]"
        @click="mobilePane = 'material'"
      >
        Material
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="mobilePane === 'practice'"
        :class="['pane-tab', { active: mobilePane === 'practice' }]"
        @click="mobilePane = 'practice'"
      >
        Práctica
        <span v-if="currentExam && !viewingExamResult" class="pane-dot" aria-label="examen en curso"></span>
      </button>
    </div>

    <div class="desk" :data-pane="mobilePane">
      <!-- Columna 1: entregas -->
      <section class="col col-deliveries" aria-labelledby="col-deliveries">
        <header class="col-head">
          <h2 id="col-deliveries">Entregas</h2>
          <span class="col-count">{{ deliveries.length }}</span>
        </header>

        <div v-if="todosStore.loading && !deliveries.length" class="col-note">Cargando tus tareas…</div>

        <DeliveryList
          v-else
          :deliveries="deliveries"
          :selected-id="selectedId"
          :other-id="OTHER"
          @select="selectDelivery"
        />

        <p v-if="!todosStore.loading && !deliveries.length" class="col-note">
          No tienes entregas pendientes. Estudia cualquier tema con «Otro tema» o
          <RouterLink to="/todos">apunta una tarea</RouterLink>.
        </p>
      </section>

      <!-- Columna 2: material -->
      <section class="col col-material" aria-labelledby="col-material">
        <header class="col-head">
          <h2 id="col-material">Material</h2>
          <span v-if="materialSource" class="col-aside">{{ materialSource }}</span>
        </header>

        <div class="col-body">
          <div class="segmented" role="tablist" aria-label="Tipo de material">
            <button
              v-for="tab in materialTabs"
              :key="tab.id"
              type="button"
              role="tab"
              :aria-selected="materialTab === tab.id"
              :class="['seg', { active: materialTab === tab.id }]"
              @click="materialTab = tab.id"
            >
              <component :is="tab.icon" class="seg-icon" />
              {{ tab.label }}
            </button>
          </div>

          <ExplanationTool
            v-show="materialTab === 'explain'"
            v-model:topic="freeTopic"
            :content="processedContent"
            :title="explainedTopic"
            :loading="loadingFreeStudy"
            :error="errorFreeStudy"
            :exam-busy="loadingExam"
            :map-busy="loadingMindMap"
            @submit="startFreeStudy"
            @clear="clearFreeStudy"
            @practice="generateExamFromFreeStudy"
            @mindmap="mindMapFromExplanation"
          />

          <PdfTool
            v-show="materialTab === 'pdf'"
            :analysis="pdfAnalysis"
            :loading="loadingPDF"
            :error="errorPDF"
            :exam-busy="loadingExam"
            :map-busy="loadingMindMap"
            :shared-file="sharedPdf"
            @analyze="analyzePDF"
            @clear="clearPDFAnalysis"
            @practice="generateExamFromPDF"
            @mindmap="mindMapFromPDF"
          />

          <!-- Mapa mental -->
          <div v-show="materialTab === 'map'" class="tool">
            <MindMapViewer
              v-if="currentMindMap || loadingMindMap || errorMindMap"
              :tree="currentMindMap?.tree"
              :loading="loadingMindMap"
              :error="mindMapErrorText"
              :saved-at="currentMindMap?.savedAt"
              :from-saved="currentMindMap?.fromSaved"
              :can-regenerate="canRegenerateMindMap"
              @close="clearMindMap"
              @retry="retryMindMap"
              @regenerate="regenerateMindMap"
              @explain="explainConcept"
            />
            <template v-else>
              <div class="tool-empty">
                <p>Convierte tu material en un mapa de conceptos.</p>
                <div class="tool-actions">
                  <button type="button" class="btn btn-secondary" :disabled="!freeStudyContent" @click="mindMapFromExplanation">
                    Desde la explicación
                  </button>
                  <button type="button" class="btn btn-secondary" :disabled="!pdfAnalysis" @click="mindMapFromPDF">
                    Desde el PDF
                  </button>
                </div>
                <p v-if="!freeStudyContent && !pdfAnalysis" class="hint">Primero pide una explicación o analiza un PDF.</p>
              </div>

              <section v-if="savedMindMaps.length" class="saved-maps" aria-labelledby="saved-maps-title">
                <h3 id="saved-maps-title" class="sub-head">Tus mapas guardados</h3>
                <ul class="saved-list">
                  <li v-for="map in savedMindMaps" :key="map.id" class="saved-item">
                    <button type="button" class="saved-open" @click="openSavedMindMap(map)">
                      <component :is="map.source === 'pdf' ? DocumentTextIcon : ChatBubbleLeftRightIcon" class="saved-icon" aria-hidden="true" />
                      <span class="saved-text">
                        <span class="saved-title">{{ map.title }}</span>
                        <span class="saved-meta">{{ map.source === 'pdf' ? 'PDF' : 'Tema' }} · {{ savedDate(map.updatedAt) }}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      class="btn-icon-only"
                      :aria-label="`Borrar el mapa de «${map.title}»`"
                      @click="mapToDelete = map"
                    >
                      <TrashIcon class="saved-icon" />
                    </button>
                  </li>
                </ul>
              </section>
            </template>
          </div>

          <ConfirmDialog
            :open="!!mapToDelete"
            title="¿Borrar este mapa?"
            :subject="mapToDelete?.title"
            text="Se borra de tus mapas guardados. Podrás crearlo otra vez desde su explicación o su PDF."
            confirm-label="Borrar mapa"
            @confirm="confirmDeleteMap"
            @cancel="mapToDelete = null"
          />
        </div>
      </section>

      <!-- Columna 3: práctica -->
      <section ref="practiceCol" class="col col-practice" aria-labelledby="col-practice">
        <header class="col-head">
          <h2 id="col-practice">Práctica</h2>
          <span v-if="lastAttempt" class="col-aside">
            Último intento
            <span class="status-chip" :class="scoreTone(lastAttempt.score)">{{ lastAttempt.score }} %</span>
          </span>
        </header>

        <div class="col-body">
          <AIErrorNotice :info="errorExam" />

          <ExamGenerator
            v-if="currentExam || loadingExam"
            :exam="currentExam"
            :loading="loadingExam"
            :preloaded-result="viewingExamResult"
            @submit-exam="handleExamSubmit"
            @close-exam="handleCloseExam"
          />

          <PracticeHome
            v-else
            :has-explanation="!!freeStudyContent"
            :has-pdf="!!pdfAnalysis"
            :history="examHistory"
            @from-explanation="generateExamFromFreeStudy"
            @from-pdf="generateExamFromPDF"
            @review="viewExamResults"
          />
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch, nextTick } from 'vue'
import {
  MapIcon,
  ChatBubbleLeftRightIcon,
  DocumentTextIcon,
  TrashIcon
} from '@heroicons/vue/24/outline'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import NavBar from '@/components/NavBar.vue'
import ExamGenerator from '@/components/ExamGenerator.vue'
import MindMapViewer, { type ExplainRequest } from '@/components/MindMapViewer.vue'
import ConfirmDialog from '@/components/todos/ConfirmDialog.vue'
import type { SavedMindMap } from '@/services/mindMaps'
import AIErrorNotice from '@/components/AIErrorNotice.vue'
import StudyPomodoro from '@/components/study/StudyPomodoro.vue'
import DeliveryList from '@/components/study/DeliveryList.vue'
import ExplanationTool from '@/components/study/ExplanationTool.vue'
import PdfTool from '@/components/study/PdfTool.vue'
import PracticeHome from '@/components/study/PracticeHome.vue'
import { useStudyMode, type ExamResult, type ExamHistory } from '@/composables/useStudyMode'
import { useTodosStore } from '@/stores/todos'
import { usePomodoroStore } from '@/stores/pomodoro'
import { useRoute, useRouter } from 'vue-router'
import { takeSharedPdf } from '@/utils/sharedFile'
import { useToast } from '@/composables/useToast'
import { dueInfo as dueInfoFor, scoreTone } from '@/utils/due'
import { byDueThenPriority } from '@/utils/todoGroups'
import type { TodoWithRelations } from '@/interfaces'

const OTHER = 'other'

const todosStore = useTodosStore()
const pomodoro = usePomodoroStore()
const toast = useToast()

const {
  loadingFreeStudy,
  loadingPDF,
  loadingExam,
  loadingMindMap,
  errorFreeStudy,
  errorPDF,
  errorExam,
  errorMindMap,
  freeStudyContent,
  pdfAnalysis,
  currentExam,
  examHistory,
  currentMindMap,
  savedMindMaps,
  canRegenerateMindMap,
  studyFreeTopic,
  analyzePDF,
  generateExam,
  submitExam,
  getExamDetails,
  loadExamHistory,
  clearFreeStudy,
  clearPDFAnalysis,
  clearCurrentExam,
  generateMindMapFromFreeStudy,
  generateMindMapFromPDF,
  openSavedMindMap,
  regenerateMindMap,
  retryMindMap,
  loadSavedMindMaps,
  removeSavedMindMap,
  clearMindMap
} = useStudyMode()

// Estado del material. Va antes que las entregas porque el watch inmediato
// de más abajo ya lo usa si las tareas estaban cargadas al montar la vista.

type MaterialTab = 'explain' | 'pdf' | 'map'
const materialTab = ref<MaterialTab>('explain')
const materialTabs = [
  { id: 'explain' as const, label: 'Explicación', icon: ChatBubbleLeftRightIcon },
  { id: 'pdf' as const, label: 'PDF', icon: DocumentTextIcon },
  { id: 'map' as const, label: 'Mapa mental', icon: MapIcon }
]

const freeTopic = ref('')
const explainedTopic = ref('')

// ---------- Entregas ----------

const deliveries = computed(() =>
  todosStore.todos
    .filter(t => t.status === 'pending' || t.status === 'in_progress')
    .sort(byDueThenPriority)
)

const selectedId = ref<string | null>(null)
const selectedTodo = computed(() => deliveries.value.find(t => t.id === selectedId.value) ?? null)

function dueInfo(todo: TodoWithRelations) {
  return dueInfoFor(todo.due_date)
}

function selectDelivery(id: string) {
  if (selectedId.value === id) return
  selectedId.value = id
  const todo = deliveries.value.find(t => t.id === id)
  freeTopic.value = todo ? todo.title : ''
  // La explicación anterior era de otra entrega
  if (freeStudyContent.value) clearFreeStudy()
  pomodoro.setLabel(todo ? todo.title : null)
  materialTab.value = 'explain'
  revealSelected()
}

// En el móvil las entregas son una tira horizontal: la elegida debe quedar a la vista
function revealSelected() {
  nextTick(() => {
    document.querySelector('.delivery.selected')?.scrollIntoView({ block: 'nearest', inline: 'start' })
  })
}

// Al cargar las tareas, se abre la entrega más urgente
watch(
  deliveries,
  list => {
    if (selectedId.value === OTHER) return
    if (selectedId.value && list.some(t => t.id === selectedId.value)) return
    const first = list[0]
    // Sin tareas todavía: no se elige nada hasta que lleguen o el usuario pulse «Otro tema»
    selectedId.value = first ? first.id : null
    if (first) {
      freeTopic.value = first.title
      pomodoro.setLabel(first.title)
      revealSelected()
    }
  },
  { immediate: true }
)

// ---------- Material ----------

const materialSource = computed(() => {
  if (materialTab.value === 'pdf' && pdfAnalysis.value) return pdfAnalysis.value.fileName
  if (materialTab.value === 'explain' && freeStudyContent.value) return 'Explicación de la IA'
  return ''
})

// La IA a veces devuelve el objeto entero serializado dentro de explanation
const processedContent = computed(() => {
  const content = freeStudyContent.value
  if (!content) return null
  if (typeof content.explanation === 'string' && content.explanation.trim().startsWith('{')) {
    try {
      return JSON.parse(content.explanation) as typeof content
    } catch {
      return content
    }
  }
  return content
})

async function startFreeStudy() {
  const topic = freeTopic.value.trim()
  if (!topic) return
  // Si se estudia la entrega tal cual, la descripción da contexto a la IA
  const todo = selectedTodo.value
  const request = todo && topic === todo.title && todo.description ? `${topic}: ${todo.description}` : topic
  explainedTopic.value = topic
  await studyFreeTopic(request)
}

// MindMapViewer ya antepone «No se pudo crear el mapa»: solo hace falta el detalle
const mindMapErrorText = computed(() => {
  const info = errorMindMap.value
  if (!info) return null
  return info.kind === 'other' ? info.message : `${info.title}. ${info.message}`
})

function mindMapFromExplanation() {
  if (!freeStudyContent.value) return
  materialTab.value = 'map'
  generateMindMapFromFreeStudy(explainedTopic.value || freeTopic.value)
}

function mindMapFromPDF() {
  if (!pdfAnalysis.value) return
  materialTab.value = 'map'
  generateMindMapFromPDF()
}

// «Explícame esto» en un nodo del mapa: se explica el concepto dentro de su tema
async function explainConcept({ concept, context }: ExplainRequest) {
  freeTopic.value = concept
  explainedTopic.value = concept
  materialTab.value = 'explain'
  mobilePane.value = 'material'
  await nextTick()
  document.getElementById('col-material')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  const where = context.length ? ` (dentro de ${context.join(' › ')})` : ''
  await studyFreeTopic(`${concept}${where}`)
}

const mapToDelete = ref<SavedMindMap | null>(null)

function savedDate(iso: string) {
  return format(new Date(iso), "d MMM", { locale: es })
}

async function confirmDeleteMap() {
  const map = mapToDelete.value
  mapToDelete.value = null
  if (!map) return
  if (await removeSavedMindMap(map.id)) toast.success('Mapa borrado.')
  else toast.error('No se pudo borrar el mapa. Revisa tu conexión e inténtalo de nuevo.')
}

// ---------- Práctica ----------

const mobilePane = ref<'material' | 'practice'>('material')
const practiceCol = ref<HTMLElement | null>(null)
const viewingExamResult = ref<ExamResult | null>(null)

// Un examen nuevo reemplaza al que estuviera abierto
function prepareNewExam() {
  if (currentExam.value) clearCurrentExam()
  viewingExamResult.value = null
  showPractice()
}

function showPractice() {
  mobilePane.value = 'practice'
  practiceCol.value?.scrollTo({ top: 0, behavior: 'smooth' })
}

async function generateExamFromFreeStudy() {
  if (!freeStudyContent.value) return
  prepareNewExam()
  await generateExam({
    topic: explainedTopic.value || freeTopic.value,
    source: 'free',
    content: freeStudyContent.value.explanation
  })
}

async function generateExamFromPDF() {
  if (!pdfAnalysis.value) return
  prepareNewExam()
  await generateExam({
    topic: pdfAnalysis.value.fileName,
    source: 'pdf',
    content: pdfAnalysis.value.explanation
  })
}

async function handleExamSubmit(answers: Record<number, string | string[]>) {
  if (!currentExam.value) return
  const result = await submitExam(currentExam.value.id, answers)
  if (result) viewingExamResult.value = result
  else toast.error('No se pudo guardar la nota. Revisa tu conexión y vuelve a enviar.')
}

async function viewExamResults(attempt: ExamHistory) {
  const { exam, result } = await getExamDetails(attempt.id)
  if (exam && result) {
    viewingExamResult.value = result
    currentExam.value = exam
    showPractice()
  } else {
    toast.error('No se pudo abrir ese examen. Inténtalo de nuevo.')
  }
}

function handleCloseExam() {
  clearCurrentExam()
  viewingExamResult.value = null
  loadExamHistory()
}

// Nota más reciente de un examen que coincida con la entrega o el material actual
const lastAttempt = computed(() => {
  const keys = [selectedTodo.value?.title, explainedTopic.value, pdfAnalysis.value?.fileName]
    .filter((k): k is string => !!k)
    .map(k => k.toLowerCase())
  if (!keys.length) return null
  return examHistory.value.find(h => keys.some(k => h.topic.toLowerCase().includes(k))) ?? null
})

onMounted(() => {
  void openSharedPdf()
  todosStore.fetchTodos({ silent: todosStore.todos.length > 0 })
  loadExamHistory()
  loadSavedMindMaps()
})

// «Compartir → Apunta» con un PDF desde otra app (public/sw-extra.js): se abre en
// la herramienta PDF, listo para analizarlo y luego practicar o hacer el mapa
const route = useRoute()
const router = useRouter()
const sharedPdf = ref<File | null>(null)

async function openSharedPdf() {
  if (route.query.shared !== 'pdf') return
  router.replace({ query: { ...route.query, shared: undefined } })
  const file = await takeSharedPdf()
  if (!file) {
    toast.error('No llegó el PDF compartido. Vuelve a compartirlo o súbelo aquí.')
    return
  }
  clearPDFAnalysis()
  materialTab.value = 'pdf'
  mobilePane.value = 'material'
  sharedPdf.value = file
  // En el teléfono la herramienta queda más abajo: se lleva la vista hasta ella
  await nextTick()
  document.getElementById('col-material')?.scrollIntoView({ block: 'start' })
}
</script>

<style scoped src="../components/study/study-ui.css"></style>

<style scoped>
/* Mapas mentales guardados */
.saved-maps {
  margin-top: 0.5rem;
}

.saved-list {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--color-line);
  border-radius: 12px;
  background: var(--color-surface);
}

.saved-item {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  padding-right: 0.375rem;
}

.saved-item + .saved-item {
  border-top: 1px solid var(--color-line);
}

.saved-open {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 0.625rem;
  padding: 0.625rem 0.75rem;
  border: none;
  border-radius: 10px;
  background: transparent;
  font: inherit;
  text-align: left;
  color: inherit;
  cursor: pointer;
}

.saved-open:hover .saved-title {
  color: var(--color-accent-ink);
}

.saved-open:focus-visible,
.saved-item .btn-icon-only:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: -2px;
}

.saved-icon {
  width: 1.125rem;
  height: 1.125rem;
  flex-shrink: 0;
  color: var(--color-gray-600);
}

.saved-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.saved-title {
  font-size: 0.9375rem;
  font-weight: 600;
  color: var(--color-gray-900);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.saved-meta {
  font-size: 0.8125rem;
  color: var(--color-gray-600);
}

.study-view {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--color-gray-50);
}

/* ---------- Cabecera ---------- */

.desk-head {
  display: flex;
  align-items: center;
  gap: 2rem;
  padding: 1rem 2rem;
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-line);
}

.head-title {
  flex: 1;
  min-width: 0;
}

.head-title h1 {
  font-size: 1.5rem;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.head-context {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.75rem;
  margin: 0.25rem 0 0;
  font-size: 0.875rem;
  color: var(--color-gray-600);
}

.head-task {
  font-weight: 600;
  color: var(--color-gray-900);
}

.head-sep::before {
  content: '·';
  margin-right: 0.75rem;
  color: var(--color-gray-400);
}

/* ---------- Mesa de tres columnas ---------- */

.pane-switch {
  display: none;
}

.desk {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 20rem minmax(0, 1fr) minmax(0, 1fr);
}

/* En escritorio la mesa ocupa la pantalla y cada columna hace scroll por su cuenta */
@media (min-width: 900px) {
  .study-view {
    height: 100vh;
  }
}

.col {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  border-right: 1px solid var(--color-line);
  scrollbar-width: thin;
  scrollbar-color: var(--color-gray-300) transparent;
}

.col:last-child {
  border-right: none;
}

.col-deliveries {
  background: var(--color-surface);
}

.col-head {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-height: 2.875rem;
  padding: 0.625rem 1.25rem;
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-line);
}

.col-head h2 {
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color-gray-600);
}

.col-count {
  font-size: 0.875rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--color-accent-ink);
}

.col-aside {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  font-size: 0.875rem;
  color: var(--color-gray-600);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.col-body {
  padding: 1.25rem 1.5rem 2rem;
}

.col-note {
  margin: 0;
  padding: 1rem 1.25rem;
  font-size: 0.875rem;
  color: var(--color-gray-600);
}

/* Segmentado de herramientas */

.segmented {
  display: inline-flex;
  gap: 0.25rem;
  padding: 0.25rem;
  margin-bottom: 1.25rem;
  background: var(--color-surface-muted);
  border-radius: 8px;
}

.seg {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.375rem 0.75rem;
  border: none;
  border-radius: 6px;
  background: transparent;
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-gray-600);
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast);
}

.seg:hover {
  color: var(--color-gray-900);
}

.seg.active {
  background: var(--color-surface);
  color: var(--color-accent-ink);
  box-shadow: 0 1px 3px rgba(26, 28, 29, 0.12);
}

.seg-icon {
  width: 1rem;
  height: 1rem;
}

/* ---------- Pantallas medianas ---------- */

@media (max-width: 1279px) {
  .desk {
    grid-template-columns: 16rem minmax(0, 1fr) minmax(0, 1fr);
  }

  .col-body {
    padding: 1rem 1.125rem 2rem;
  }
}

/* ---------- Móvil y tableta: una columna de trabajo ---------- */

@media (max-width: 899px) {
  .desk-head {
    flex-direction: column;
    align-items: stretch;
    gap: 0.75rem;
    padding: 1rem;
  }

  .head-title h1 {
    font-size: 1.25rem;
  }

  .desk {
    display: block;
    height: auto;
  }

  .col {
    overflow: visible;
    border-right: none;
  }

  .col-head {
    position: static;
    padding: 0.625rem 1rem;
  }

  /* Entregas como tira horizontal */
  .col-deliveries {
    border-bottom: 1px solid var(--color-line);
  }

  .pane-switch {
    display: flex;
    padding: 0 1rem;
    background: var(--color-surface);
    border-bottom: 1px solid var(--color-line);
    order: 3;
  }

  .pane-tab {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.375rem;
    padding: 0.75rem 0.5rem;
    border: none;
    border-bottom: 2px solid transparent;
    margin-bottom: -1px;
    background: transparent;
    font: inherit;
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--color-gray-600);
    cursor: pointer;
  }

  .pane-tab.active {
    color: var(--color-accent-ink);
    border-bottom-color: var(--color-accent-strong);
  }

  .pane-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--color-accent-strong);
  }

  .desk[data-pane='material'] .col-practice,
  .desk[data-pane='practice'] .col-material {
    display: none;
  }

  .col-material .col-head,
  .col-practice .col-head {
    display: none;
  }

  .col-body {
    padding: 1rem 1rem 6rem;
  }

  .segmented {
    display: flex;
  }

  .seg {
    flex: 1;
    justify-content: center;
  }
}

@media (max-width: 899px) {
  /* El interruptor va entre las entregas y la columna de trabajo */
  .study-view {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
  }

  .desk {
    display: contents;
  }

  .col-deliveries { order: 2; }
  .col-material,
  .col-practice { order: 4; }
  .desk-head { order: 1; }
}

@media (max-width: 480px) {
  .seg {
    padding: 0.375rem 0.5rem;
    white-space: nowrap;
  }

  .seg-icon {
    display: none;
  }
}
</style>
