<template>
  <div class="mindmap-viewer">
    <div class="mindmap-head">
      <h3>Mapa mental</h3>
      <span v-if="savedText" class="service">{{ savedText }}</span>
      <button type="button" class="icon-btn" aria-label="Cerrar el mapa mental" @click="$emit('close')">
        <XMarkIcon class="icon-sm" />
      </button>
    </div>

    <div v-if="loading" class="state" role="status">
      <span class="spinner-lg" aria-hidden="true"></span>
      <p>Ordenando los conceptos…</p>
    </div>

    <div v-else-if="error" class="state state-error" role="alert">
      <ExclamationCircleIcon class="state-icon" />
      <p>No se pudo crear el mapa. {{ error }}</p>
      <button type="button" class="btn btn-secondary" @click="$emit('retry')">
        <ArrowPathIcon class="icon-sm" />
        Reintentar
      </button>
    </div>

    <template v-else-if="tree">
      <div
        ref="canvas"
        class="canvas"
        @pointerdown.capture="onPointerDown"
        @pointerup.capture="onPointerUp"
        @keydown.capture="onNodeKeydown"
      >
        <div ref="mermaidContainer" class="mermaid-container"></div>

        <div
          v-if="menu"
          ref="menuEl"
          class="node-menu"
          role="dialog"
          :aria-label="`Opciones de «${menu.label}»`"
          :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
        >
          <p class="node-menu-title">{{ menu.label }}</p>
          <button type="button" class="menu-btn" @click="explain(menu.path)">
            <ChatBubbleLeftRightIcon class="icon-sm" />
            Explícame esto
          </button>
          <button v-if="menu.foldable" type="button" class="menu-btn" @click="toggleBranch(menu.path)">
            <component :is="collapsed.has(menu.path) ? ChevronDownIcon : ChevronUpIcon" class="icon-sm" />
            {{ collapsed.has(menu.path) ? 'Desplegar rama' : 'Plegar rama' }}
          </button>
        </div>

        <p class="canvas-hint">Toca un concepto para explicarlo o plegar su rama. Rueda o pellizco para acercar, arrastra para moverte.</p>
      </div>

      <p v-if="actionError" class="action-error" role="alert">{{ actionError }}</p>
      <div class="actions">
        <button type="button" class="btn btn-primary" @click="downloadMindMap">
          <ArrowDownTrayIcon class="icon-sm" />
          Descargar PNG
        </button>
        <button v-if="branches.length" type="button" class="btn btn-ghost" @click="toggleAll">
          <component :is="allCollapsed ? ArrowsPointingOutIcon : ArrowsPointingInIcon" class="icon-sm" />
          {{ allCollapsed ? 'Desplegar todo' : 'Plegar todo' }}
        </button>
        <button type="button" class="btn btn-ghost" @click="copyToClipboard">
          <ClipboardDocumentIcon class="icon-sm" />
          {{ copied ? 'Código copiado' : 'Copiar código' }}
        </button>
        <button v-if="canRegenerate" type="button" class="btn btn-ghost" @click="$emit('regenerate')">
          <ArrowPathIcon class="icon-sm" />
          Generar de nuevo
        </button>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch, nextTick, onBeforeUnmount } from 'vue'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { escapeHtml } from '../utils/html'
import { useEscapeKey } from '@/composables/useEscapeKey'
import {
  ROOT_PATH,
  ancestorLabels,
  foldableBranches,
  mindMapToMermaid,
  nodeAtPath,
  visibleNodePaths,
  type MindMapNode
} from '@/utils/mindmap'
import {
  XMarkIcon,
  ExclamationCircleIcon,
  ArrowPathIcon,
  ArrowDownTrayIcon,
  ClipboardDocumentIcon,
  ChatBubbleLeftRightIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon
} from '@heroicons/vue/24/outline'
import mermaid from 'mermaid'
import panzoom from 'panzoom'

interface Props {
  tree?: MindMapNode | null
  loading?: boolean
  error?: string | null
  /** Fecha en que se guardó; null si todavía no está guardado */
  savedAt?: string | null
  /** true si se abrió de los guardados sin llamar a la IA */
  fromSaved?: boolean
  /** Se tiene el material con el que se hizo, así que se puede pedir otro */
  canRegenerate?: boolean
}

export interface ExplainRequest {
  concept: string
  /** Ramas por encima del concepto, del tema central hacia abajo */
  context: string[]
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'close'): void
  (e: 'retry'): void
  (e: 'regenerate'): void
  (e: 'explain', request: ExplainRequest): void
}>()

const canvas = ref<HTMLElement | null>(null)
const mermaidContainer = ref<HTMLElement | null>(null)
const menuEl = ref<HTMLElement | null>(null)
const copied = ref(false)
const actionError = ref<string | null>(null)
const collapsed = ref<Set<string>>(new Set())
const menu = ref<{ path: string; label: string; foldable: boolean; x: number; y: number } | null>(null)
let panzoomInstance: ReturnType<typeof panzoom> | null = null
let renderCount = 0
// Concepto que recupera el foco tras redibujar (al plegar o desplegar su rama)
let pendingFocus: string | null = null

const savedText = computed(() => {
  if (!props.savedAt) return ''
  const date = format(new Date(props.savedAt), "d 'de' MMMM", { locale: es })
  return props.fromSaved ? `Guardado el ${date}` : 'Guardado en tus mapas'
})

const mermaidCode = computed(() => (props.tree ? mindMapToMermaid(props.tree, collapsed.value) : ''))
const branches = computed(() => (props.tree ? foldableBranches(props.tree) : []))
const allCollapsed = computed(() => branches.value.length > 0 && branches.value.every(b => collapsed.value.has(b)))

onMounted(() => {
  mermaid.initialize({
    startOnLoad: false,
    theme: 'base',
    securityLevel: 'strict',
    fontFamily: "'Figtree Variable', 'Figtree Fallback', system-ui, sans-serif",
    themeVariables: {
      // Nodos en petróleo, el color del estudio en Apunta, con líneas suaves
      primaryColor: '#ecf3f3',
      primaryTextColor: '#1a1c1d',
      primaryBorderColor: '#4e7d82',
      secondaryColor: '#f5f9f9',
      secondaryTextColor: '#1a1c1d',
      secondaryBorderColor: '#d3e3e4',
      tertiaryColor: '#faf8f5',
      tertiaryTextColor: '#374151',
      tertiaryBorderColor: '#d6d1c8',
      lineColor: '#4e7d82',
      nodeBorder: '#4e7d82',
      mainBkg: '#ecf3f3',
      fontSize: '16px',
      fontFamily: "'Figtree Variable', 'Figtree Fallback', system-ui, sans-serif"
    }
  })
  renderMermaid()
})

onBeforeUnmount(() => panzoomInstance?.dispose())

// Un mapa nuevo empieza con todas las ramas desplegadas
watch(
  () => props.tree,
  () => {
    collapsed.value = new Set()
    menu.value = null
  }
)

// El contenedor solo existe cuando hay mapa: se dibuja al aparecer y con cada cambio
watch([mermaidCode, () => props.loading, () => props.error], () => renderMermaid())

async function renderMermaid() {
  await nextTick()
  const container = mermaidContainer.value
  if (!props.tree || !container) return

  const current = ++renderCount
  const code = mermaidCode.value
  const paths = visibleNodePaths(props.tree, collapsed.value)

  try {
    const { svg } = await mermaid.render(`mindmap-${Date.now()}`, code)
    // Si llegó otro dibujo mientras tanto, este ya no vale
    if (current !== renderCount || container !== mermaidContainer.value) return

    panzoomInstance?.dispose()
    panzoomInstance = null
    container.innerHTML = svg

    const svgElement = container.querySelector('svg')
    if (!svgElement) return
    prepareNodes(svgElement, paths)

    panzoomInstance = panzoom(svgElement, {
      maxZoom: 3,
      minZoom: 0.5,
      smoothScroll: false,
      bounds: true,
      boundsPadding: 0.1,
      // Enter y la barra espaciadora abren el menú del nodo, no mueven el mapa
      filterKey: () => true
    })
    panzoomInstance.on('panstart', () => (menu.value = null))
    panzoomInstance.on('zoom', () => (menu.value = null))

    if (pendingFocus) {
      container.querySelector<SVGGElement>(`[data-path="${pendingFocus}"]`)?.focus({ preventScroll: true })
      pendingFocus = null
    }
  } catch (error: unknown) {
    console.error('Error renderizando mermaid:', error)
    container.innerHTML = `
      <div style="padding: 1.25rem; color: #991b1b;">
        <p style="font-weight: 600; margin: 0 0 0.75rem;">No se pudo dibujar el mapa.</p>
        <pre style="text-align: left; background: #fee2e2; padding: 0.75rem; border-radius: 8px; overflow: auto; font-size: 0.875rem; max-height: 16rem;">${escapeHtml(code)}</pre>
        <p style="margin: 0.75rem 0 0; font-size: 0.875rem;">Pulsa «Generar de nuevo».</p>
      </div>
    `
  }
}

/** Marca cada nodo del SVG con su id y lo hace alcanzable con el teclado */
function prepareNodes(svg: SVGSVGElement, paths: string[]) {
  svg.querySelectorAll<SVGGElement>('g.mindmap-node').forEach(group => {
    const index = Number(group.id.replace(/^node_/, ''))
    const path = paths[index]
    const node = path && props.tree ? nodeAtPath(props.tree, path) : null
    if (!path || !node) return
    group.dataset.path = path
    group.setAttribute('tabindex', '0')
    group.setAttribute('role', 'button')
    group.setAttribute('aria-haspopup', 'dialog')
    const hidden = collapsed.value.has(path) ? ', rama plegada' : ''
    group.setAttribute('aria-label', `${node.label}${hidden}. Abre las opciones del concepto`)
  })
}

// ---------- Tocar un nodo ----------

// Un arrastre mueve el mapa; solo un toque corto (sin desplazarse) abre el menú
let pointerStart: { x: number; y: number; time: number } | null = null

function onPointerDown(event: PointerEvent) {
  // Los botones del menú gestionan su propio clic
  if (menuEl.value?.contains(event.target as Node)) {
    pointerStart = null
    return
  }
  pointerStart = { x: event.clientX, y: event.clientY, time: event.timeStamp }
}

function onPointerUp(event: PointerEvent) {
  const start = pointerStart
  pointerStart = null
  if (!start) return
  const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y)
  if (moved > 6 || event.timeStamp - start.time > 600) return

  const group = (event.target as Element | null)?.closest<SVGGElement>('g.mindmap-node[data-path]')
  if (group) openMenu(group)
  else menu.value = null
}

function onNodeKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  const group = (event.target as Element | null)?.closest<SVGGElement>('g.mindmap-node[data-path]')
  if (!group) return
  event.preventDefault()
  openMenu(group)
}

async function openMenu(group: SVGGElement) {
  const path = group.dataset.path
  const node = path && props.tree ? nodeAtPath(props.tree, path) : null
  if (!path || !node || !canvas.value) return

  const box = canvas.value.getBoundingClientRect()
  const rect = group.getBoundingClientRect()
  const menuWidth = 224
  const x = Math.min(Math.max(rect.left - box.left + rect.width / 2 - menuWidth / 2, 8), box.width - menuWidth - 8)
  const below = rect.bottom - box.top + 6
  const y = below + 120 > box.height ? Math.max(rect.top - box.top - 126, 8) : below

  menu.value = { path, label: node.label, foldable: path !== ROOT_PATH && node.children.length > 0, x, y }
  await nextTick()
  menuEl.value?.querySelector<HTMLButtonElement>('button')?.focus()
}

function closeMenu() {
  const path = menu.value?.path
  menu.value = null
  if (path) mermaidContainer.value?.querySelector<SVGGElement>(`[data-path="${path}"]`)?.focus({ preventScroll: true })
}

useEscapeKey(closeMenu, () => menu.value !== null)

function onDocumentPointerDown(event: PointerEvent) {
  if (menu.value && !canvas.value?.contains(event.target as Node)) menu.value = null
}
onMounted(() => document.addEventListener('pointerdown', onDocumentPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocumentPointerDown))

function explain(path: string) {
  const node = props.tree ? nodeAtPath(props.tree, path) : null
  if (!node || !props.tree) return
  menu.value = null
  emit('explain', { concept: node.label, context: ancestorLabels(props.tree, path) })
}

function toggleBranch(path: string) {
  const next = new Set(collapsed.value)
  if (next.has(path)) next.delete(path)
  else next.add(path)
  menu.value = null
  pendingFocus = path
  collapsed.value = next
}

function toggleAll() {
  menu.value = null
  collapsed.value = allCollapsed.value ? new Set() : new Set(branches.value)
}

// ---------- Descargar y copiar ----------

async function downloadMindMap() {
  actionError.value = null
  try {
    const svg = mermaidContainer.value?.querySelector('svg')
    if (!svg) return

    // Se exporta sin el zoom ni el desplazamiento del usuario
    const svgClone = svg.cloneNode(true) as SVGElement
    svgClone.removeAttribute('style')
    svgClone.querySelectorAll('[tabindex]').forEach(el => el.removeAttribute('tabindex'))

    const bbox = svg.getBBox()
    const width = bbox.width || 800
    const height = bbox.height || 600
    svgClone.setAttribute('width', width.toString())
    svgClone.setAttribute('height', height.toString())
    svgClone.setAttribute('viewBox', `${bbox.x} ${bbox.y} ${width} ${height}`)

    const svgData = new XMLSerializer().serializeToString(svgClone)
    // Data URL directa: evita problemas de CORS al pintarla en el canvas
    const dataUrl = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgData)))}`

    const canvasEl = document.createElement('canvas')
    const ctx = canvasEl.getContext('2d')
    if (!ctx) return
    canvasEl.width = width
    canvasEl.height = height
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)

    const img = new Image()
    img.onload = () => {
      ctx.drawImage(img, 0, 0, width, height)
      canvasEl.toBlob(blob => {
        if (!blob) return
        const link = document.createElement('a')
        link.download = `mapa-mental-${Date.now()}.png`
        link.href = URL.createObjectURL(blob)
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 100)
      }, 'image/png', 1.0)
    }
    img.onerror = error => {
      console.error('Error cargando imagen:', error)
      actionError.value = 'No se pudo convertir el mapa en imagen. Copia el código en su lugar.'
    }
    img.src = dataUrl
  } catch (error) {
    console.error('Error descargando mapa:', error)
    actionError.value = 'No se pudo descargar el mapa.'
  }
}

async function copyToClipboard() {
  if (!mermaidCode.value) return
  try {
    await navigator.clipboard.writeText(mermaidCode.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch (error) {
    console.error('Error copiando al portapapeles:', error)
  }
}
</script>

<style scoped>
.mindmap-viewer {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.mindmap-head {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.mindmap-head h3 {
  font-size: 1.125rem;
  font-weight: 700;
}

.service {
  margin-right: auto;
  font-size: 0.75rem;
  color: var(--color-gray-600);
}

.mindmap-head .icon-btn {
  margin-left: auto;
}

.action-error {
  margin: 0;
  font-size: 0.875rem;
  color: var(--color-error-ink);
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--color-gray-600);
  cursor: pointer;
}

.icon-btn:hover {
  background: var(--color-surface-muted);
  color: var(--color-gray-900);
}

.icon-sm {
  width: 1.125rem;
  height: 1.125rem;
}

.canvas {
  position: relative;
  border: 1px solid var(--color-line);
  border-radius: 12px;
  background: var(--color-surface);
  overflow: hidden;
}

.mermaid-container {
  min-height: 22rem;
  max-height: 60vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  cursor: grab;
}

.mermaid-container:active {
  cursor: grabbing;
}

.mermaid-container :deep(svg) {
  max-width: 100%;
  height: auto;
}


.canvas-hint {
  margin: 0;
  padding: 0.375rem 0.75rem;
  border-top: 1px solid var(--color-line);
  font-size: 0.75rem;
  color: var(--color-gray-600);
  background: var(--color-gray-50);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.btn {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.5625rem 1rem;
  border: 1px solid transparent;
  border-radius: 8px;
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast), border-color var(--transition-fast);
}

.btn-primary {
  background: var(--color-accent-wash);
  color: var(--color-accent-ink);
  border: 1px solid var(--color-accent-tint);
}

.btn-primary:hover {
  background: var(--color-accent-hover);
}

.btn-secondary {
  background: var(--color-surface);
  border-color: var(--color-gray-300);
  color: var(--color-gray-800);
}

.btn-secondary:hover {
  border-color: var(--color-accent-tint);
  background: var(--color-accent-wash);
  color: var(--color-accent-ink);
}

.btn-ghost {
  background: transparent;
  color: var(--color-gray-700);
}

.btn-ghost:hover {
  background: var(--color-surface-muted);
}

.btn:focus-visible,
.icon-btn:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  padding: 3rem 1rem;
  border: 1px solid var(--color-line);
  border-radius: 12px;
  background: var(--color-surface);
  text-align: center;
}

.state p {
  margin: 0;
  font-size: 1rem;
  color: var(--color-gray-600);
  max-width: 40ch;
}

.state-error {
  border-color: var(--color-error-tint);
  background: var(--color-error-wash);
}

.state-error p {
  color: var(--color-error-ink);
}

.state-icon {
  width: 1.75rem;
  height: 1.75rem;
  color: var(--color-error-ink);
}

.spinner-lg {
  width: 1.75rem;
  height: 1.75rem;
  border: 3px solid var(--color-accent-wash);
  border-top-color: var(--color-accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .spinner-lg { animation: none; }
}

/* Nodos tocables */
.mermaid-container :deep(g.mindmap-node[data-path]) {
  cursor: pointer;
}

.mermaid-container :deep(g.mindmap-node[data-path]:hover) {
  filter: brightness(0.96);
}

.mermaid-container :deep(g.mindmap-node[data-path]:focus) {
  outline: none;
}

.mermaid-container :deep(g.mindmap-node[data-path]:focus-visible) {
  outline: 2px solid var(--color-accent);
  outline-offset: 3px;
}

.node-menu {
  position: absolute;
  z-index: 2;
  width: 14rem;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  padding: 0.375rem;
  border: 1px solid var(--color-line);
  border-radius: 10px;
  background: var(--color-surface);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.12);
}

.node-menu-title {
  margin: 0;
  padding: 0.375rem 0.5rem 0.25rem;
  font-size: 0.8125rem;
  font-weight: 700;
  color: var(--color-gray-900);
  overflow-wrap: anywhere;
}

.menu-btn {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.5rem;
  padding: 0.5rem;
  border: none;
  border-radius: 6px;
  background: transparent;
  font: inherit;
  font-size: 0.875rem;
  color: var(--color-gray-800);
  text-align: left;
  cursor: pointer;
}

.menu-btn:hover {
  background: var(--color-accent-wash);
  color: var(--color-accent-ink);
}

.menu-btn:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: -2px;
}
</style>
