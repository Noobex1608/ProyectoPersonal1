<template>
  <div class="pdf-uploader">
    <div
      :class="['drop-zone', { dragging: isDragging, 'has-file': selectedFile }]"
      @drop.prevent="handleDrop"
      @dragover.prevent="isDragging = true"
      @dragleave.prevent="isDragging = false"
    >
      <input
        id="pdf-file"
        ref="fileInput"
        type="file"
        accept=".pdf,application/pdf"
        class="file-input"
        @change="handleFileSelect"
      />

      <div v-if="!selectedFile" class="drop-empty">
        <DocumentArrowUpIcon class="drop-icon" />
        <p class="drop-title">Arrastra aquí el PDF de la clase</p>
        <button type="button" class="btn-secondary" @click="triggerFileInput">Elegir archivo</button>
        <p class="drop-hint">Solo PDF, hasta 5 MB</p>
      </div>

      <div v-else class="file-row">
        <DocumentCheckIcon class="file-icon" />
        <div class="file-details">
          <p class="file-name">{{ selectedFile.name }}</p>
          <p class="file-size">{{ formatFileSize(selectedFile.size) }}</p>
        </div>
        <button type="button" class="remove-button" aria-label="Quitar el PDF" :disabled="loading || extracting" @click="removeFile">
          <XMarkIcon class="icon" />
        </button>
      </div>
    </div>

    <div v-if="extracting" class="progress" role="status">
      <div class="progress-text">
        <span>Leyendo el PDF…</span>
        <span class="progress-num">{{ extractionProgress }} %</span>
      </div>
      <div class="progress-bar">
        <div class="progress-fill" :style="{ transform: `scaleX(${extractionProgress / 100})` }"></div>
      </div>
    </div>

    <div v-if="error" class="error-message" role="alert">
      <ExclamationCircleIcon class="error-icon" />
      <p>{{ error }}</p>
    </div>

    <button
      v-if="selectedFile && !extracting"
      type="button"
      class="analyze-button"
      :disabled="loading"
      @click="analyzeFile"
    >
      <span v-if="loading" class="spinner-sm" aria-hidden="true"></span>
      <SparklesIcon v-else class="button-icon" />
      {{ loading ? 'Analizando, puede tardar un minuto…' : 'Analizar PDF' }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { logger } from '@/utils/logger'
import { ref, watch } from 'vue'
import {
  DocumentArrowUpIcon,
  DocumentCheckIcon,
  XMarkIcon,
  SparklesIcon,
  ExclamationCircleIcon
} from '@heroicons/vue/24/outline'

// Props
interface Props {
  loading?: boolean
  /** Un PDF que llega de fuera (compartido desde otra app): se deja elegido */
  initialFile?: File | null
}

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  initialFile: null
})

// Emits
const emit = defineEmits<{
  'pdf-uploaded': [file: File]
  'pdf-analyzed': [file: File, text: string]
}>()

// Estado
const fileInput = ref<HTMLInputElement | null>(null)
const selectedFile = ref<File | null>(null)
const isDragging = ref(false)
const extracting = ref(false)
const extractionProgress = ref(0)
const extractedText = ref<string>('')
const error = ref<string | null>(null)

/**
 * Maneja la selección de archivo desde el input
 */
function handleFileSelect(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.files && input.files[0]) {
    processFile(input.files[0])
  }
}

/**
 * Maneja el drop de archivo
 */
function handleDrop(event: DragEvent) {
  isDragging.value = false
  
  const files = event.dataTransfer?.files
  if (files && files[0]) {
    processFile(files[0])
  }
}

/**
 * Procesa el archivo seleccionado
 */
function processFile(file: File) {
  error.value = null

  // Validar tipo
  if (file.type !== 'application/pdf') {
    error.value = 'Ese archivo no es un PDF. Elige un archivo .pdf.'
    return
  }

  // Validar tamaño (5MB)
  if (file.size > 5 * 1024 * 1024) {
    error.value = 'El PDF pesa más de 5 MB. Prueba con uno más ligero o divídelo.'
    return
  }

  selectedFile.value = file
  emit('pdf-uploaded', file)
}

watch(
  () => props.initialFile,
  file => {
    if (file) processFile(file)
  },
  { immediate: true }
)

/**
 * Extrae texto del PDF usando PDF.js
 */
/**
 * Detecta si el texto extraído tiene caracteres corruptos
 */
function isTextCorrupted(text: string): boolean {
  const sample = text.substring(0, 500)
  // Contar caracteres raros o repetición de patrones corruptos
  const strangeChars = (sample.match(/[^\x20-\x7E\u00A0-\u024F\u1E00-\u1EFF\n]/g) || []).length
  const strangeRatio = strangeChars / sample.length
  
  // Si más del 20% son caracteres extraños, está corrupto
  return strangeRatio > 0.2
}

/**
 * Extrae texto de PDF - intenta múltiples estrategias
 */
async function extractTextFromPDF(file: File): Promise<string> {
  extracting.value = true
  extractionProgress.value = 0

  try {
    logger.debug('Extrayendo texto del PDF...')
    
    // Leer archivo como ArrayBuffer
    const arrayBuffer = await file.arrayBuffer()
    
    extractionProgress.value = 30
    
    // ESTRATEGIA 1: Usar unpdf (rápido y simple)
    try {
      const { extractText } = await import('unpdf')
      const result = await extractText(arrayBuffer, {
        mergePages: false
      })
      
      // unpdf puede devolver array de páginas o texto completo
      const text = Array.isArray(result.text) ? result.text.join('\n\n') : result.text
      
      // Si el texto no está corrupto, usarlo
      if (text && !isTextCorrupted(text)) {
        extractionProgress.value = 100
        logger.debug(`✅ Texto extraído con unpdf: ${text.length} caracteres`)
        return text.trim()
      } else {
        console.warn('⚠️ Texto de unpdf está corrupto, intentando PDF.js...')
      }
    } catch (unpdfError) {
      console.warn('Error con unpdf:', unpdfError)
    }
    
    // ESTRATEGIA 2: PDF.js con extracción página por página
    extractionProgress.value = 50
    logger.debug('Usando PDF.js como fallback...')
    
    const pdfjsLib = await import('pdfjs-dist')
    const pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker.default
    
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer })
    const pdf = await loadingTask.promise
    
    let fullText = ''
    
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum)
      const textContent = await page.getTextContent()
      
      // Agrupar por líneas
      const lines: Map<number, string[]> = new Map()
      
      for (const item of textContent.items) {
        if ('str' in item && item.str.trim()) {
          const y = Math.round(item.transform[5])
          if (!lines.has(y)) lines.set(y, [])
          lines.get(y)!.push(item.str.trim())
        }
      }
      
      // Ordenar y unir
      const pageText = Array.from(lines.entries())
        .sort((a, b) => b[0] - a[0])
        .map(([_, texts]) => texts.join(' '))
        .join('\n')
      
      fullText += `--- Diapositiva ${pageNum} ---\n${pageText}\n\n`
      extractionProgress.value = 50 + Math.floor((pageNum / pdf.numPages) * 50)
    }
    
    extractionProgress.value = 100
    
    if (!fullText.trim()) {
      throw new Error('No se pudo extraer texto. El PDF podría ser una imagen escaneada sin OCR.')
    }
    
    logger.debug(`✅ Texto extraído con PDF.js: ${fullText.length} caracteres`)
    return fullText.trim()
    
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Error al extraer texto del PDF'
    console.error('Error:', err)
    throw err
  } finally {
    extracting.value = false
  }
}

/**
 * Analiza el archivo con IA
 */
async function analyzeFile() {
  if (!selectedFile.value) return

  error.value = null

  try {
    // Extraer texto del PDF
    const text = await extractTextFromPDF(selectedFile.value)
    
    if (!text) {
      error.value = 'No se pudo extraer texto del PDF'
      return
    }

    extractedText.value = text
    emit('pdf-analyzed', selectedFile.value, text)
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Error al analizar el PDF'
    console.error('Error:', err)
  }
}

/**
 * Remueve el archivo seleccionado
 */
function removeFile() {
  selectedFile.value = null
  extractedText.value = ''
  error.value = null
  if (fileInput.value) {
    fileInput.value.value = ''
  }
}

/**
 * Abre el selector de archivos
 */
function triggerFileInput() {
  fileInput.value?.click()
}

/**
 * Formatea el tamaño del archivo
 */
function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes'
  const k = 1024
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i]
}
</script>

<style scoped>
.pdf-uploader {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.drop-zone {
  position: relative;
  border: 1.5px dashed var(--color-gray-300);
  border-radius: 12px;
  background: var(--color-surface);
  transition: border-color var(--transition-fast), background var(--transition-fast);
}

.drop-zone.dragging {
  border-color: var(--color-accent);
  background: var(--color-accent-wash);
}

.drop-zone.has-file {
  border-style: solid;
  border-color: var(--color-line);
}

.file-input {
  display: none;
}

.drop-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  padding: 1.75rem 1rem;
  text-align: center;
}

.drop-icon {
  width: 2rem;
  height: 2rem;
  color: var(--color-gray-500);
}

.dragging .drop-icon {
  color: var(--color-accent-ink);
}

.drop-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
  color: var(--color-gray-900);
}

.drop-hint {
  margin: 0;
  font-size: 0.75rem;
  color: var(--color-gray-600);
}

.btn-secondary {
  padding: 0.5rem 0.875rem;
  border: 1px solid var(--color-gray-300);
  border-radius: 8px;
  background: var(--color-surface);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-gray-800);
  cursor: pointer;
  transition: background var(--transition-fast), border-color var(--transition-fast), color var(--transition-fast);
}

.btn-secondary:hover {
  border-color: var(--color-accent-tint);
  background: var(--color-accent-wash);
  color: var(--color-accent-ink);
}

.file-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 0.875rem;
}

.file-icon {
  width: 1.75rem;
  height: 1.75rem;
  flex-shrink: 0;
  color: var(--color-success-strong);
}

.file-details {
  flex: 1;
  min-width: 0;
}

.file-name {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-gray-900);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.file-size {
  margin: 0;
  font-size: 0.75rem;
  color: var(--color-gray-600);
}

.remove-button {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  flex-shrink: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--color-gray-600);
  cursor: pointer;
}

.remove-button:hover:not(:disabled) {
  background: var(--color-error-wash);
  color: var(--color-error-ink);
}

.remove-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.icon {
  width: 1.125rem;
  height: 1.125rem;
}

.progress {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.progress-text {
  display: flex;
  justify-content: space-between;
  font-size: 0.875rem;
  color: var(--color-gray-700);
}

.progress-num {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.progress-bar {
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

.error-message {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--color-error-tint);
  border-radius: 8px;
  background: var(--color-error-wash);
}

.error-message p {
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.5;
  color: var(--color-error-ink);
}

.error-icon {
  width: 1.125rem;
  height: 1.125rem;
  flex-shrink: 0;
  margin-top: 0.125rem;
  color: var(--color-error-ink);
}

.analyze-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  align-self: flex-start;
  padding: 0.5625rem 1rem;
  border: 1px solid var(--color-accent-tint);
  border-radius: 8px;
  background: var(--color-accent-wash);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-accent-ink);
  cursor: pointer;
  transition: background var(--transition-fast);
}

.analyze-button:hover:not(:disabled) {
  background: var(--color-accent-hover);
}

.analyze-button:disabled {
  opacity: 0.6;
  cursor: progress;
}

.button-icon {
  width: 1.125rem;
  height: 1.125rem;
}

.spinner-sm {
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

.btn-secondary:focus-visible,
.remove-button:focus-visible,
.analyze-button:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .spinner-sm { animation: none; }
  .progress-fill { transition: none; }
}
</style>
