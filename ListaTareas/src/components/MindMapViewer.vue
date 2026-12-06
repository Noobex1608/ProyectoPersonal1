<template>
  <div class="mindmap-viewer">
    <div class="mindmap-head">
      <h3>Mapa mental</h3>
      <span v-if="serviceBadgeText" class="service">{{ serviceBadgeText }}</span>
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

    <template v-else-if="mermaidCode || imageUrl">
      <div v-if="imageUrl" class="canvas">
        <img :src="imageUrl" alt="Mapa mental del tema" class="mindmap-image" />
      </div>
      <div v-else class="canvas">
        <div ref="mermaidContainer" class="mermaid-container">
          <pre class="mermaid">{{ mermaidCode }}</pre>
        </div>
        <p class="canvas-hint">Rueda del ratón para acercar, arrastra para moverte</p>
      </div>

      <p v-if="actionError" class="action-error" role="alert">{{ actionError }}</p>
      <div class="actions">
        <button type="button" class="btn btn-primary" @click="downloadMindMap">
          <ArrowDownTrayIcon class="icon-sm" />
          Descargar PNG
        </button>
        <button v-if="mermaidCode" type="button" class="btn btn-ghost" @click="copyToClipboard">
          <ClipboardDocumentIcon class="icon-sm" />
          {{ copied ? 'Código copiado' : 'Copiar código' }}
        </button>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { logger } from '@/utils/logger'
import { ref, computed, onMounted, watch, nextTick } from 'vue'
import { escapeHtml } from '../utils/html'
import {
  XMarkIcon,
  ExclamationCircleIcon, 
  ArrowPathIcon,
  ArrowDownTrayIcon,
  ClipboardDocumentIcon
} from '@heroicons/vue/24/outline'
import mermaid from 'mermaid'
import panzoom from 'panzoom'

interface Props {
  mermaidCode?: string
  imageUrl?: string
  loading?: boolean
  error?: string | null
  service?: 'groq' | null
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'close'): void
  (e: 'retry'): void
}>()

const mermaidContainer = ref<HTMLElement | null>(null)
const renderError = ref<string | null>(null)
const copied = ref(false)
const actionError = ref<string | null>(null)
let panzoomInstance: any = null

const serviceBadgeText = computed(() => {
  if (props.service === 'groq') return 'Hecho con Groq'
  return ''
})

// Inicializar Mermaid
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
  if (props.mermaidCode) {
    renderMermaid()
  }
})

// Re-renderizar cuando cambie el código
watch(() => props.mermaidCode, () => {
  if (props.mermaidCode) {
    renderMermaid()
  }
})

async function renderMermaid() {
  if (!props.mermaidCode || !mermaidContainer.value) return
  
  await nextTick()
  renderError.value = null
  
  try {
    const container = mermaidContainer.value
    if (!container) return

    // Limpiar contenido previo
    container.innerHTML = ''
    
    // Generar ID único para el diagrama
    const id = `mermaid-${Date.now()}`
    
    // Renderizar usando mermaid.render
    const { svg } = await mermaid.render(id, props.mermaidCode)
    
    // Insertar el SVG generado
    container.innerHTML = svg
    
    // Agregar zoom y pan interactivo al SVG
    await nextTick()
    const svgElement = container.querySelector('svg')
    if (svgElement) {
      // Limpiar instancia previa si existe
      if (panzoomInstance) {
        panzoomInstance.dispose()
      }
      
      // Crear nueva instancia de panzoom
      panzoomInstance = panzoom(svgElement, {
        maxZoom: 3,
        minZoom: 0.5,
        smoothScroll: false,
        bounds: true,
        boundsPadding: 0.1
      })
      
      logger.debug('✅ Zoom y pan habilitados en el mapa mental')
    }
    
  } catch (error: any) {
    console.error('Error renderizando mermaid:', error)
    renderError.value = error?.message || 'Error al renderizar el diagrama'
    
    // Mostrar el código como fallback
    if (mermaidContainer.value) {
      mermaidContainer.value.innerHTML = `
        <div style="padding: 1.25rem; color: #991b1b;">
          <p style="font-weight: 600; margin: 0 0 0.75rem;">La IA devolvió un mapa con errores de formato y no se puede dibujar.</p>
          <pre style="text-align: left; background: #fee2e2; padding: 0.75rem; border-radius: 8px; overflow: auto; font-size: 0.875rem; max-height: 16rem;">${escapeHtml(props.mermaidCode)}</pre>
          <p style="margin: 0.75rem 0 0; font-size: 0.875rem;">Pulsa cerrar y vuelve a generarlo.</p>
        </div>
      `
    }
  }
}

async function downloadMindMap() {
  actionError.value = null
  try {
    // Si hay imagen, descargarla directamente
    if (props.imageUrl) {
      const link = document.createElement('a')
      link.download = `mapa-mental-${Date.now()}.png`
      link.href = props.imageUrl
      link.click()
      return
    }
    
    // Si hay código Mermaid, convertir SVG a PNG
    const svg = mermaidContainer.value?.querySelector('svg')
    if (!svg) return

    // Clonar el SVG para no modificar el original
    const svgClone = svg.cloneNode(true) as SVGElement
    
    // Obtener dimensiones del SVG
    const bbox = svg.getBBox()
    const width = bbox.width || 800
    const height = bbox.height || 600
    
    // Configurar el SVG clonado
    svgClone.setAttribute('width', width.toString())
    svgClone.setAttribute('height', height.toString())
    svgClone.setAttribute('viewBox', `${bbox.x} ${bbox.y} ${width} ${height}`)
    
    // Serializar el SVG
    const svgData = new XMLSerializer().serializeToString(svgClone)
    
    // Crear data URL directamente (evita problemas CORS)
    const svgBase64 = btoa(unescape(encodeURIComponent(svgData)))
    const dataUrl = `data:image/svg+xml;base64,${svgBase64}`
    
    // Crear canvas
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    canvas.width = width
    canvas.height = height
    
    // Fondo blanco
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)

    const img = new Image()
    
    img.onload = () => {
      ctx.drawImage(img, 0, 0, width, height)
      
      // Convertir a blob y descargar
      canvas.toBlob((blob) => {
        if (!blob) return
        const link = document.createElement('a')
        link.download = `mapa-mental-${Date.now()}.png`
        link.href = URL.createObjectURL(blob)
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 100)
      }, 'image/png', 1.0)
    }
    
    img.onerror = (error) => {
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
  if (!props.mermaidCode) return
  
  try {
    await navigator.clipboard.writeText(props.mermaidCode)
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

.mermaid {
  margin: 0;
  font-size: 0.875rem;
  color: var(--color-gray-600);
  white-space: pre-wrap;
}

.canvas-hint {
  margin: 0;
  padding: 0.375rem 0.75rem;
  border-top: 1px solid var(--color-line);
  font-size: 0.75rem;
  color: var(--color-gray-600);
  background: var(--color-gray-50);
}

.mindmap-image {
  display: block;
  width: 100%;
  height: auto;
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
</style>
