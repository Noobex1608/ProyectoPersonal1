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

      <div class="pomo" :class="{ 'is-break': pomodoro.isBreak }" role="group" aria-label="Pomodoro">
        <div class="pomo-readout">
          <span class="pomo-phase">
            {{ pomodoro.running || !pomodoro.started ? pomodoro.phaseLabel : 'En pausa' }}
            <template v-if="!pomodoro.isBreak"> · bloque {{ pomodoro.cycleBlock }} de 4</template>
          </span>
          <span class="pomo-time" aria-live="off">{{ pomodoro.display }}</span>
        </div>
        <span class="pomo-meter" aria-hidden="true">
          <span class="pomo-track">
            <span class="pomo-fill" :style="{ transform: `scaleX(${pomodoro.progress})` }"></span>
          </span>
          <span class="pomo-ticks">
            <span
              v-for="n in 4"
              :key="n"
              class="pomo-tick"
              :class="{ done: n <= pomodoro.completed, current: !pomodoro.isBreak && n === pomodoro.completed + 1 }"
            ></span>
          </span>
        </span>
        <div class="pomo-actions">
          <button type="button" class="btn btn-primary" @click="togglePomodoro">
            <PauseIcon v-if="pomodoro.running" class="btn-icon" />
            <PlayIcon v-else class="btn-icon" />
            {{ pomodoro.running ? 'Pausar' : pomodoro.started ? 'Reanudar' : 'Iniciar' }}
          </button>
          <button
            type="button"
            class="btn-icon-only"
            :aria-label="pomodoro.isBreak ? 'Saltar el descanso' : 'Terminar el bloque'"
            :title="pomodoro.isBreak ? 'Saltar el descanso' : 'Terminar el bloque'"
            @click="pomodoro.skip()"
          >
            <ForwardIcon class="btn-icon" />
          </button>
          <button
            type="button"
            class="btn-icon-only"
            aria-label="Reiniciar el ciclo"
            title="Reiniciar el ciclo"
            :disabled="!pomodoro.started && pomodoro.completed === 0"
            @click="pomodoro.reset()"
          >
            <ArrowPathIcon class="btn-icon" />
          </button>
        </div>
      </div>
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

        <ul v-else class="delivery-list">
          <li v-for="todo in deliveries" :key="todo.id">
            <button
              type="button"
              class="delivery"
              :class="{ selected: selectedId === todo.id }"
              :aria-pressed="selectedId === todo.id"
              @click="selectDelivery(todo.id)"
            >
              <span class="delivery-title">{{ todo.title }}</span>
              <span class="delivery-meta">
                <span class="delivery-sub">{{ todo.category?.name ?? dueInfo(todo).date }}</span>
                <span class="status-chip" :class="dueInfo(todo).tone">{{ dueInfo(todo).short }}</span>
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              class="delivery delivery-other"
              :class="{ selected: selectedId === OTHER }"
              :aria-pressed="selectedId === OTHER"
              @click="selectDelivery(OTHER)"
            >
              <PlusIcon class="other-icon" />
              <span class="delivery-title">Otro tema</span>
            </button>
          </li>
        </ul>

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

          <!-- Explicación -->
          <div v-show="materialTab === 'explain'" class="tool">
            <form class="ask" @submit.prevent="startFreeStudy">
              <label for="study-topic" class="sr-only">Tema a explicar</label>
              <input
                id="study-topic"
                v-model="freeTopic"
                type="text"
                class="ask-input"
                placeholder="¿Qué no te queda claro? Ej: cuándo elegir u y dv"
                autocomplete="off"
              />
              <button type="submit" class="btn btn-primary" :disabled="!freeTopic.trim() || loadingFreeStudy">
                <span v-if="loadingFreeStudy" class="spinner" aria-hidden="true"></span>
                <SparklesIcon v-else class="btn-icon" />
                {{ loadingFreeStudy ? 'Explicando…' : 'Explicar' }}
              </button>
            </form>

            <div v-if="errorFreeStudy" class="notice notice-error" role="alert">
              <ExclamationCircleIcon class="notice-icon" />
              <p>No se pudo generar la explicación. {{ errorFreeStudy }} Inténtalo de nuevo en un momento.</p>
            </div>

            <div v-if="loadingFreeStudy" class="skeleton" aria-hidden="true">
              <span></span><span></span><span></span><span class="short"></span>
            </div>

            <article v-else-if="processedContent" class="explanation">
              <div class="explanation-head">
                <h3>{{ explainedTopic }}</h3>
                <button type="button" class="btn-text" @click="clearFreeStudy">Borrar</button>
              </div>
              <div class="prose" v-html="formatContent(processedContent.explanation || '')"></div>

              <template v-if="processedContent.keyPoints?.length">
                <h4 class="sub-head">Puntos clave</h4>
                <ul class="dot-list">
                  <li v-for="(point, i) in processedContent.keyPoints" :key="i">{{ point }}</li>
                </ul>
              </template>

              <template v-if="processedContent.examples?.length">
                <h4 class="sub-head">Ejemplos</h4>
                <ul class="example-list">
                  <li v-for="(example, i) in processedContent.examples" :key="i">{{ example }}</li>
                </ul>
              </template>

              <div class="tool-actions">
                <button type="button" class="btn btn-secondary" :disabled="loadingExam" @click="generateExamFromFreeStudy">
                  <ClipboardDocumentCheckIcon class="btn-icon" />
                  Practicar con esto
                </button>
                <button type="button" class="btn btn-ghost" :disabled="loadingMindMap" @click="mindMapFromExplanation">
                  <MapIcon class="btn-icon" />
                  Mapa mental
                </button>
              </div>
            </article>

            <p v-else-if="!errorFreeStudy" class="tool-empty">
              Escribe lo que quieras entender, o pulsa «Explicar» para repasar la entrega elegida desde cero.
            </p>
          </div>

          <!-- PDF -->
          <div v-show="materialTab === 'pdf'" class="tool">
            <PDFUploader
              v-if="!pdfAnalysis"
              :loading="loadingPDF"
              @pdf-analyzed="handlePDFAnalyzed"
            />

            <div v-if="errorPDF" class="notice notice-error" role="alert">
              <ExclamationCircleIcon class="notice-icon" />
              <p class="pre-line">No se pudo analizar el PDF. {{ errorPDF }}</p>
              <button type="button" class="btn-icon-only small" aria-label="Cerrar aviso" @click="errorPDF = null">
                <XMarkIcon class="btn-icon" />
              </button>
            </div>

            <article v-if="pdfAnalysis" class="explanation">
              <div class="explanation-head">
                <h3>Resumen de {{ pdfName }}</h3>
                <button type="button" class="btn-text" @click="clearPDFAnalysis">Cambiar PDF</button>
              </div>
              <p class="lead">{{ pdfAnalysis.summary }}</p>

              <template v-if="pdfAnalysis.mainTopics.length">
                <h4 class="sub-head">Temas</h4>
                <ul class="tag-list">
                  <li v-for="(topic, i) in pdfAnalysis.mainTopics" :key="i">{{ topic }}</li>
                </ul>
              </template>

              <template v-if="pdfAnalysis.keyConcepts.length">
                <h4 class="sub-head">Conceptos clave</h4>
                <dl class="concepts">
                  <div v-for="(concept, i) in pdfAnalysis.keyConcepts" :key="i" class="concept">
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
                <div class="prose" v-html="formatContent(pdfAnalysis.explanation)"></div>
              </details>

              <div class="tool-actions">
                <button type="button" class="btn btn-secondary" :disabled="loadingExam" @click="generateExamFromPDF">
                  <ClipboardDocumentCheckIcon class="btn-icon" />
                  Practicar con este PDF
                </button>
                <button type="button" class="btn btn-ghost" :disabled="loadingMindMap" @click="mindMapFromPDF">
                  <MapIcon class="btn-icon" />
                  Mapa mental
                </button>
              </div>
            </article>
          </div>

          <!-- Mapa mental -->
          <div v-show="materialTab === 'map'" class="tool">
            <MindMapViewer
              v-if="currentMindMap || currentMindMapImage || loadingMindMap || errorMindMap"
              :mermaid-code="currentMindMap ?? undefined"
              :image-url="currentMindMapImage ?? undefined"
              :loading="loadingMindMap"
              :error="errorMindMap"
              :service="mindMapService"
              @close="clearMindMap"
              @retry="retryMindMap"
            />
            <div v-else class="tool-empty">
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
          </div>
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
          <div v-if="errorExam" class="notice notice-error" role="alert">
            <ExclamationCircleIcon class="notice-icon" />
            <p>No se pudo generar el examen. {{ errorExam }}</p>
          </div>

          <ExamGenerator
            v-if="currentExam || loadingExam"
            :exam="currentExam"
            :loading="loadingExam"
            :preloaded-result="viewingExamResult"
            @submit-exam="handleExamSubmit"
            @close-exam="handleCloseExam"
          />

          <template v-else>
            <div class="practice-start">
              <h3>Ponte a prueba</h3>
              <p>Un examen de 10 preguntas hecho con tu material. Te lo corrige al momento y guarda la nota.</p>
              <div class="tool-actions">
                <button type="button" class="btn btn-primary" :disabled="!freeStudyContent" @click="generateExamFromFreeStudy">
                  De la explicación
                </button>
                <button type="button" class="btn btn-secondary" :disabled="!pdfAnalysis" @click="generateExamFromPDF">
                  Del PDF
                </button>
              </div>
              <p v-if="!freeStudyContent && !pdfAnalysis" class="hint">Necesitas una explicación o un PDF en la columna Material.</p>
            </div>

            <div class="history">
              <h3 class="history-head">Intentos anteriores</h3>
              <ul v-if="examHistory.length" class="history-list">
                <li v-for="attempt in examHistory" :key="attempt.id + attempt.date" class="attempt">
                  <div class="attempt-text">
                    <span class="attempt-topic">{{ attempt.topic }}</span>
                    <span class="attempt-date">{{ formatDate(attempt.date) }}</span>
                  </div>
                  <span class="status-chip" :class="scoreTone(attempt.score)">{{ attempt.score }} %</span>
                  <button type="button" class="btn-text" @click="viewExamResults(attempt)">Revisar</button>
                </li>
              </ul>
              <p v-else class="hint">Aún no has hecho exámenes. Tus notas aparecerán aquí.</p>
            </div>
          </template>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch, nextTick } from 'vue'
import { differenceInCalendarDays, format } from 'date-fns'
import { es } from 'date-fns/locale'
import {
  SparklesIcon,
  XMarkIcon,
  ExclamationCircleIcon,
  ClipboardDocumentCheckIcon,
  ArrowPathIcon,
  ForwardIcon,
  MapIcon,
  PlusIcon,
  ChevronRightIcon,
  ChatBubbleLeftRightIcon,
  DocumentTextIcon
} from '@heroicons/vue/24/outline'
import { PauseIcon, PlayIcon } from '@heroicons/vue/24/solid'
import NavBar from '@/components/NavBar.vue'
import PDFUploader from '@/components/PDFUploader.vue'
import ExamGenerator from '@/components/ExamGenerator.vue'
import MindMapViewer from '@/components/MindMapViewer.vue'
import { useStudyMode, type ExamResult, type ExamHistory } from '@/composables/useStudyMode'
import { useTodosStore } from '@/stores/todos'
import { usePomodoroStore } from '@/stores/pomodoro'
import { useToast } from '@/composables/useToast'
import { escapeHtml } from '@/utils/html'
import type { Priority, TodoWithRelations } from '@/interfaces'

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
  currentMindMapImage,
  mindMapService,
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
  clearMindMap
} = useStudyMode()

// ---------- Entregas ----------

const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, medium: 2, low: 3 }

const deliveries = computed(() =>
  todosStore.todos
    .filter(t => t.status === 'pending' || t.status === 'in_progress')
    .sort((a, b) => {
      const da = a.due_date ? new Date(a.due_date).getTime() : Infinity
      const db = b.due_date ? new Date(b.due_date).getTime() : Infinity
      if (da !== db) return da - db
      return PRIORITY_RANK[a.priority as Priority] - PRIORITY_RANK[b.priority as Priority]
    })
)

const selectedId = ref<string | null>(null)
const selectedTodo = computed(() => deliveries.value.find(t => t.id === selectedId.value) ?? null)

type Tone = 'late' | 'soon' | 'later' | 'none'

interface DueInfo {
  short: string
  long: string
  date: string
  tone: Tone
}

function dueInfo(todo: TodoWithRelations): DueInfo {
  if (!todo.due_date) return { short: 'Sin fecha', long: 'Sin fecha de entrega', date: 'Sin fecha', tone: 'none' }
  const due = new Date(todo.due_date)
  const days = differenceInCalendarDays(due, new Date())
  const date = format(due, "EEEE d 'de' MMMM", { locale: es })
  if (days < 0) {
    const n = -days
    return { short: 'Atrasada', long: `Atrasada ${n} ${n === 1 ? 'día' : 'días'}`, date, tone: 'late' }
  }
  if (days === 0) return { short: 'Hoy', long: 'Vence hoy', date, tone: 'soon' }
  if (days === 1) return { short: 'Mañana', long: 'Vence mañana', date, tone: 'soon' }
  return {
    short: `En ${days} días`,
    long: `Vence en ${days} días`,
    date,
    tone: days <= 3 ? 'soon' : 'later'
  }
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

type MaterialTab = 'explain' | 'pdf' | 'map'
const materialTab = ref<MaterialTab>('explain')
const materialTabs = [
  { id: 'explain' as const, label: 'Explicación', icon: ChatBubbleLeftRightIcon },
  { id: 'pdf' as const, label: 'PDF', icon: DocumentTextIcon },
  { id: 'map' as const, label: 'Mapa mental', icon: MapIcon }
]

const freeTopic = ref('')
const explainedTopic = ref('')

const pdfName = computed(() => pdfAnalysis.value?.fileName.replace(/\.pdf$/i, '') ?? '')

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

async function handlePDFAnalyzed(file: File, text: string) {
  await analyzePDF(file, text)
}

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

function retryMindMap() {
  if (pdfAnalysis.value && !freeStudyContent.value) mindMapFromPDF()
  else mindMapFromExplanation()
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

function scoreTone(score: number): string {
  if (score >= 70) return 'good'
  if (score >= 50) return 'soon'
  return 'late'
}

// ---------- Pomodoro ----------

function togglePomodoro() {
  if (!pomodoro.running && selectedTodo.value) pomodoro.setLabel(selectedTodo.value.title)
  pomodoro.toggle()
}

// ---------- Utilidades ----------

function formatDate(date: string): string {
  return format(new Date(date), "d MMM yyyy, HH:mm", { locale: es })
}

// Markdown básico a HTML seguro: se escapa primero y luego se añaden etiquetas conocidas
function formatContent(content: string): string {
  if (!content) return ''
  const text = escapeHtml(content)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()

  const inline = (s: string) =>
    s.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\*(.*?)\*/g, '<em>$1</em>')

  let html = ''
  for (const block of text.split(/\n\n+/)) {
    const para = block.trim()
    if (!para) continue
    const heading = para.match(/^(#{1,6})\s+(.+)$/)
    if (heading && heading[2]) {
      html += `<h4>${inline(heading[2])}</h4>`
      continue
    }
    if (/^[-•*]\s/.test(para) || /^\d+[.)]\s/.test(para)) {
      html += '<ul>'
      for (const line of para.split('\n')) {
        const item = line.replace(/^[-•*]\s+/, '').replace(/^\d+[.)]\s+/, '').trim()
        if (item) html += `<li>${inline(item)}</li>`
      }
      html += '</ul>'
      continue
    }
    html += `<p>${inline(para).replace(/\n/g, '<br>')}</p>`
  }
  return html
}

onMounted(() => {
  todosStore.fetchTodos({ silent: todosStore.todos.length > 0 })
  loadExamHistory()
})
</script>

<style scoped>
.study-view {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--color-gray-50);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

/* ---------- Cabecera ---------- */

.desk-head {
  display: flex;
  align-items: center;
  gap: 2rem;
  padding: 1rem 2rem;
  background: #fff;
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

.pomo {
  display: grid;
  grid-template-columns: auto 11rem auto;
  align-items: center;
  gap: 1rem;
}

.pomo-readout {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  line-height: 1.1;
}

.pomo-phase {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--color-primary-ink);
}

.is-break .pomo-phase {
  color: var(--color-success-ink);
}

.pomo-time {
  font-size: 2rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
  color: var(--color-gray-900);
}

.pomo-meter {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

/* Los cuatro bloques del ciclo: hechos en tomate, el actual con borde */
.pomo-ticks {
  display: flex;
  gap: 0.25rem;
}

.pomo-tick {
  flex: 1;
  height: 4px;
  border-radius: 9999px;
  background: var(--color-surface-muted);
  transition: background 400ms cubic-bezier(0.16, 1, 0.3, 1);
}

.pomo-tick.done {
  background: var(--color-primary-strong);
}

.pomo-tick.current {
  background: var(--color-primary-tint);
}

.pomo-track {
  height: 6px;
  border-radius: 9999px;
  background: var(--color-surface-muted);
  overflow: hidden;
}

.pomo-fill {
  display: block;
  height: 100%;
  background: linear-gradient(135deg, var(--color-tomato), var(--color-sandy));
  transform-origin: left center;
  transition: transform 1s linear, background 600ms cubic-bezier(0.16, 1, 0.3, 1);
}

.is-break .pomo-fill {
  background: var(--color-success-strong);
}

.pomo-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

/* ---------- Botones ---------- */

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  padding: 0.5625rem 1rem;
  border-radius: 8px;
  border: 1px solid transparent;
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.25;
  cursor: pointer;
  white-space: nowrap;
  transition: background var(--transition-fast), border-color var(--transition-fast), color var(--transition-fast);
}

.btn:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.btn-primary {
  background: var(--color-primary-strong);
  color: #fff;
}

.btn-primary:hover:not(:disabled) {
  background: var(--color-primary-ink);
}

.btn-secondary {
  background: #fff;
  border-color: var(--color-gray-300);
  color: var(--color-gray-800);
}

.btn-secondary:hover:not(:disabled) {
  border-color: var(--color-primary-tint);
  background: var(--color-primary-wash);
  color: var(--color-primary-ink);
}

.btn-ghost {
  background: transparent;
  color: var(--color-gray-700);
}

.btn-ghost:hover:not(:disabled) {
  background: var(--color-surface-muted);
}

.btn-text {
  flex-shrink: 0;
  white-space: nowrap;
  border: none;
  background: none;
  padding: 0.25rem 0.375rem;
  border-radius: 6px;
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-primary-ink);
  cursor: pointer;
}

.btn-text:hover {
  background: var(--color-primary-wash);
}

.btn-icon-only {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--color-gray-600);
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast);
}

.btn-icon-only:hover:not(:disabled) {
  background: var(--color-surface-muted);
  color: var(--color-gray-900);
}

.btn-icon-only:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.btn-icon-only.small {
  width: 1.75rem;
  height: 1.75rem;
  flex-shrink: 0;
}

.btn-icon {
  width: 1.125rem;
  height: 1.125rem;
  flex-shrink: 0;
}

.btn:focus-visible,
.btn-text:focus-visible,
.btn-icon-only:focus-visible,
.delivery:focus-visible,
.seg:focus-visible,
.pane-tab:focus-visible,
.ask-input:focus-visible,
.more summary:focus-visible {
  outline: 2px solid var(--color-primary-strong);
  outline-offset: 2px;
}

.spinner {
  width: 1rem;
  height: 1rem;
  border: 2px solid rgba(255, 255, 255, 0.4);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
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
  background: #fff;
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
  background: #fff;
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
  color: var(--color-primary-ink);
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

/* Entregas */

.delivery-list {
  list-style: none;
}

.delivery {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  width: 100%;
  padding: 0.875rem 1.25rem;
  border: none;
  border-bottom: 1px solid var(--color-line);
  background: #fff;
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition: background var(--transition-fast);
}

.delivery:hover {
  background: var(--color-gray-50);
}

.delivery.selected {
  background: var(--color-primary-wash);
}

.delivery-title {
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.35;
  color: var(--color-gray-900);
}

.delivery.selected .delivery-title {
  color: var(--color-primary-ink);
}

.delivery-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.delivery-sub {
  font-size: 0.75rem;
  color: var(--color-gray-600);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.delivery-other {
  flex-direction: row;
  align-items: center;
  gap: 0.5rem;
}

.delivery-other .delivery-title {
  font-size: 0.875rem;
  color: var(--color-primary-ink);
}

.other-icon {
  width: 1rem;
  height: 1rem;
  color: var(--color-primary-ink);
}

/* Estado con color y texto sobre su fondo */
.status-chip {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  padding: 0.125rem 0.5rem;
  border-radius: 9999px;
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.status-chip.late {
  background: var(--color-error-wash);
  color: var(--color-error-ink);
}

.status-chip.soon {
  background: var(--color-amber-wash);
  color: var(--color-amber-ink);
}

.status-chip.later,
.status-chip.none {
  background: var(--color-surface-muted);
  color: var(--color-gray-700);
}

.status-chip.good {
  background: var(--color-success-wash);
  color: var(--color-success-ink);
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
  background: #fff;
  color: var(--color-primary-ink);
  box-shadow: 0 1px 3px rgba(26, 28, 29, 0.12);
}

.seg-icon {
  width: 1rem;
  height: 1rem;
}

/* Herramienta */

.tool {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.ask {
  display: flex;
  gap: 0.5rem;
}

.ask-input {
  flex: 1;
  min-width: 0;
  padding: 0.5625rem 0.75rem;
  border: 1px solid var(--color-gray-300);
  border-radius: 8px;
  background: #fff;
  font: inherit;
  font-size: 1rem;
  color: var(--color-gray-900);
  transition: border-color var(--transition-fast);
}

.ask-input::placeholder {
  color: var(--color-gray-500);
}

.ask-input:hover {
  border-color: var(--color-gray-400);
}

.tool-empty,
.tool-empty p {
  margin: 0;
  font-size: 1rem;
  line-height: 1.6;
  color: var(--color-gray-600);
  max-width: 60ch;
}

.tool-empty .tool-actions {
  margin-top: 1rem;
}

.hint {
  margin: 0.75rem 0 0;
  font-size: 0.875rem;
  color: var(--color-gray-600);
}

.notice {
  display: flex;
  align-items: flex-start;
  gap: 0.625rem;
  padding: 0.75rem 0.875rem;
  border-radius: 8px;
  border: 1px solid var(--color-error-tint);
  background: var(--color-error-wash);
}

.notice p {
  flex: 1;
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.5;
  color: var(--color-error-ink);
}

.notice .pre-line {
  white-space: pre-line;
}

.notice-icon {
  width: 1.25rem;
  height: 1.25rem;
  flex-shrink: 0;
  color: var(--color-error-ink);
}

.skeleton {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  padding-top: 0.5rem;
}

.skeleton span {
  height: 0.875rem;
  border-radius: 6px;
  background: linear-gradient(90deg, var(--color-surface-muted), #fff, var(--color-surface-muted));
  background-size: 200% 100%;
  animation: shimmer 1.4s ease-in-out infinite;
}

.skeleton .short {
  width: 60%;
}

@keyframes shimmer {
  from { background-position: 100% 0; }
  to { background-position: -100% 0; }
}

/* Contenido leído */

.explanation {
  display: flex;
  flex-direction: column;
}

.explanation-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 0.5rem;
}

.explanation-head h3 {
  min-width: 0;
  font-size: 1.25rem;
  font-weight: 700;
  line-height: 1.3;
  text-wrap: balance;
}

.lead {
  margin: 0;
  font-size: 1rem;
  line-height: 1.65;
  color: var(--color-gray-700);
  max-width: 68ch;
}

.prose {
  font-size: 1rem;
  line-height: 1.65;
  color: var(--color-gray-700);
  max-width: 68ch;
}

.prose :deep(p) {
  margin: 0 0 0.875rem;
}

.prose :deep(h4) {
  margin: 1.25rem 0 0.5rem;
  font-size: 1rem;
  font-weight: 700;
  color: var(--color-gray-900);
}

.prose :deep(ul) {
  list-style: disc;
  margin: 0 0 0.875rem;
  padding-left: 1.25rem;
}

.prose :deep(li) {
  margin-bottom: 0.25rem;
}

.prose :deep(li::marker) {
  color: var(--color-tomato);
}

.prose :deep(strong) {
  color: var(--color-gray-900);
}

.sub-head {
  margin: 1.25rem 0 0.5rem;
  font-size: 1rem;
  font-weight: 700;
  color: var(--color-gray-900);
}

.dot-list,
.example-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  max-width: 68ch;
}

.dot-list li {
  position: relative;
  padding-left: 1rem;
  font-size: 1rem;
  line-height: 1.55;
  color: var(--color-gray-700);
}

.dot-list li::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0.55em;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-tomato);
}

.example-list li {
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--color-line);
  border-radius: 8px;
  background: #fff;
  font-size: 0.875rem;
  line-height: 1.55;
  color: var(--color-gray-700);
}

.tag-list {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
}

.tag-list li {
  padding: 0.25rem 0.5rem;
  border: 1px solid var(--color-line);
  border-radius: 9999px;
  background: #fff;
  font-size: 0.875rem;
  color: var(--color-gray-800);
}

.concepts {
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--color-line);
  max-width: 68ch;
}

.concept {
  padding: 0.625rem 0;
  border-bottom: 1px solid var(--color-line);
}

.concept dt {
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--color-gray-900);
}

.concept dd {
  margin: 0.125rem 0 0;
  font-size: 0.875rem;
  line-height: 1.55;
  color: var(--color-gray-700);
}

.more {
  margin-top: 1rem;
}

.more summary {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  list-style: none;
  width: fit-content;
  padding: 0.25rem 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-primary-ink);
  cursor: pointer;
  border-radius: 6px;
}

.more[open] summary {
  margin-bottom: 0.75rem;
}

.more summary::-webkit-details-marker {
  display: none;
}

.summary-icon {
  width: 1rem;
  height: 1rem;
  transition: transform 200ms cubic-bezier(0.16, 1, 0.3, 1);
}

.more[open] .summary-icon {
  transform: rotate(90deg);
}

.tool-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 1.25rem;
}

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

/* ---------- Pantallas medianas ---------- */

@media (max-width: 1279px) {
  .desk {
    grid-template-columns: 16rem minmax(0, 1fr) minmax(0, 1fr);
  }

  .col-body {
    padding: 1rem 1.125rem 2rem;
  }

  .pomo {
    grid-template-columns: auto 7rem auto;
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

  .pomo {
    grid-template-columns: auto 1fr auto;
    gap: 0.75rem;
  }

  .pomo-readout {
    align-items: flex-start;
  }

  .pomo-time {
    font-size: 1.5rem;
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

  .delivery-list {
    display: flex;
    gap: 0.5rem;
    padding: 0.75rem 1rem;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scroll-padding-inline: 1rem;
    scrollbar-width: none;
  }

  .delivery-list::-webkit-scrollbar {
    display: none;
  }

  .delivery-list > li {
    flex: 0 0 15rem;
    scroll-snap-align: start;
  }

  .delivery-list > li:last-child {
    flex-basis: auto;
  }

  .delivery {
    height: 100%;
    padding: 0.75rem;
    border: 1px solid var(--color-line);
    border-radius: 12px;
  }

  .delivery.selected {
    border-color: var(--color-primary-tint);
  }

  .delivery-other {
    padding: 0.75rem 1rem;
  }

  .pane-switch {
    display: flex;
    padding: 0 1rem;
    background: #fff;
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
    color: var(--color-primary-ink);
    border-bottom-color: var(--color-primary-strong);
  }

  .pane-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--color-primary-strong);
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

  .pomo-actions .btn {
    padding: 0.5625rem 0.75rem;
  }

  .ask {
    flex-direction: column;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pomo-fill,
  .pomo-tick,
  .summary-icon,
  .skeleton span,
  .spinner {
    transition: none;
    animation: none;
  }
}
</style>
