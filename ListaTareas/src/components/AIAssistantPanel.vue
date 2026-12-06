<template>
  <!-- Columna lateral (escritorio): la lista de herramientas, siempre a mano -->
  <aside class="ai-card" aria-labelledby="ai-card-title">
    <header class="ai-card-header">
      <span class="ai-mark" aria-hidden="true"><SparklesIcon /></span>
      <div>
        <h2 id="ai-card-title" class="ai-card-title">Asistente IA</h2>
        <p class="ai-card-caption">Trabaja sobre tus propias tareas</p>
      </div>
    </header>
    <ul class="tool-list">
      <li v-for="tool in TOOLS" :key="tool.id">
        <button type="button" class="tool" @click="openTool(tool.id)">
          <component :is="tool.icon" class="tool-icon" aria-hidden="true" />
          <span class="tool-text">
            <span class="tool-name">{{ tool.name }}</span>
            <span class="tool-hint">{{ tool.hint }}</span>
          </span>
          <ChevronRightIcon class="tool-chevron" aria-hidden="true" />
        </button>
      </li>
    </ul>
  </aside>

  <!-- Panel deslizante: la herramienta abierta (o el menú, en el móvil) -->
  <Teleport to="body">
    <transition name="drawer">
      <div v-if="drawerOpen" class="drawer-scrim" @click.self="close" @keydown.esc="close">
        <section
          class="drawer"
          role="dialog"
          aria-modal="true"
          :aria-label="activeTool ? activeTool.name : 'Asistente IA'"
        >
          <header class="drawer-header">
            <button
              v-if="activeTool && openedFromMenu"
              type="button"
              class="drawer-btn"
              aria-label="Volver a las herramientas"
              @click="activeId = null"
            >
              <ArrowLeftIcon aria-hidden="true" />
            </button>
            <span v-else class="ai-mark ai-mark--small" aria-hidden="true"><SparklesIcon /></span>
            <h2 class="drawer-title">{{ activeTool ? activeTool.name : 'Asistente IA' }}</h2>
            <button ref="closeBtn" type="button" class="drawer-btn" aria-label="Cerrar" @click="close">
              <XMarkIcon aria-hidden="true" />
            </button>
          </header>

          <div class="drawer-body">
            <ul v-if="!activeTool" class="tool-list tool-list--drawer">
              <li v-for="tool in TOOLS" :key="tool.id">
                <button type="button" class="tool" @click="activeId = tool.id">
                  <component :is="tool.icon" class="tool-icon" aria-hidden="true" />
                  <span class="tool-text">
                    <span class="tool-name">{{ tool.name }}</span>
                    <span class="tool-hint">{{ tool.hint }}</span>
                  </span>
                  <ChevronRightIcon class="tool-chevron" aria-hidden="true" />
                </button>
              </li>
            </ul>
            <ProductivityChart v-else-if="activeId === 'productivity'" />
            <SubtaskGenerator v-else-if="activeId === 'subtasks'" />
            <DailySummary v-else-if="activeId === 'summary'" />
            <ConflictDetector v-else-if="activeId === 'conflicts'" />
          </div>
        </section>
      </div>
    </transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  SparklesIcon,
  ChartBarIcon,
  QueueListIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  ChevronRightIcon,
  ArrowLeftIcon,
  XMarkIcon
} from '@heroicons/vue/24/outline'
import ProductivityChart from './ProductivityChart.vue'
import SubtaskGenerator from './SubtaskGenerator.vue'
import DailySummary from './DailySummary.vue'
import ConflictDetector from './ConflictDetector.vue'

type ToolId = 'summary' | 'subtasks' | 'conflicts' | 'productivity'

const TOOLS = [
  { id: 'summary' as ToolId, name: 'Resumen del día', hint: 'Qué toca hoy y por dónde empezar', icon: DocumentTextIcon },
  { id: 'subtasks' as ToolId, name: 'Dividir en subtareas', hint: 'Parte una tarea grande en pasos', icon: QueueListIcon },
  { id: 'conflicts' as ToolId, name: 'Detectar sobrecarga', hint: 'Días con demasiadas entregas', icon: ExclamationTriangleIcon },
  { id: 'productivity' as ToolId, name: 'Productividad', hint: 'Cómo vas en las últimas semanas', icon: ChartBarIcon }
]

const drawerOpen = ref(false)
const activeId = ref<ToolId | null>(null)
const openedFromMenu = ref(false)
const closeBtn = ref<HTMLButtonElement | null>(null)
let returnFocus: HTMLElement | null = null

const activeTool = computed(() => TOOLS.find(t => t.id === activeId.value) ?? null)

function show() {
  returnFocus = document.activeElement as HTMLElement | null
  drawerOpen.value = true
}

function openTool(id: ToolId) {
  activeId.value = id
  openedFromMenu.value = false
  show()
}

// En el móvil la columna lateral no se ve: un botón abre el menú en el panel
function openMenu() {
  activeId.value = null
  openedFromMenu.value = true
  show()
}

function close() {
  drawerOpen.value = false
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') close()
}

watch(drawerOpen, async open => {
  document.body.style.overflow = open ? 'hidden' : ''
  if (open) {
    document.addEventListener('keydown', onKeydown)
    await nextTick()
    closeBtn.value?.focus()
  } else {
    document.removeEventListener('keydown', onKeydown)
    returnFocus?.focus()
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  document.body.style.overflow = ''
})

defineExpose({ openMenu })
</script>

<style scoped>
.ai-card {
  padding: 1rem;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(26, 28, 29, 0.08);
}

.ai-card-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0 0.25rem 0.875rem;
  border-bottom: 1px solid var(--color-line);
}

.ai-mark {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 8px;
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-sandy) 100%);
  color: var(--color-gray-900);
}

.ai-mark svg {
  width: 1.25rem;
  height: 1.25rem;
}

.ai-mark--small {
  width: 2rem;
  height: 2rem;
}

.ai-card-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
  color: var(--color-gray-900);
}

.ai-card-caption {
  margin: 0;
  font-size: 0.75rem;
  color: var(--color-gray-500);
}

.tool-list {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0.5rem 0 0;
  padding: 0;
  list-style: none;
}

.tool {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  padding: 0.625rem 0.5rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  text-align: left;
  color: inherit;
  transition: background-color var(--transition-fast);
}

.tool:hover {
  background: var(--color-primary-wash);
}

.tool-icon {
  width: 1.25rem;
  height: 1.25rem;
  color: var(--color-primary-ink);
}

.tool-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.tool-name {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-gray-900);
}

.tool-hint {
  font-size: 0.75rem;
  color: var(--color-gray-500);
}

.tool-chevron {
  width: 1rem;
  height: 1rem;
  color: var(--color-gray-400);
}

.drawer-scrim {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  justify-content: flex-end;
  padding-top: var(--safe-top);
  background: rgba(26, 28, 29, 0.4);
}

.drawer {
  display: flex;
  flex-direction: column;
  width: min(560px, 100vw);
  height: 100%;
  background: var(--color-gray-50);
  box-shadow: -12px 0 32px -12px rgba(26, 28, 29, 0.3);
}

.drawer-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-line);
}

.drawer-title {
  flex: 1;
  margin: 0;
  font-size: 1.125rem;
  font-weight: 600;
  color: var(--color-gray-900);
}

.drawer-btn {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--color-gray-500);
}

.drawer-btn:hover {
  background: var(--color-surface-muted);
  color: var(--color-gray-900);
}

.drawer-btn svg {
  width: 1.25rem;
  height: 1.25rem;
}

.drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 1rem;
}

.tool-list--drawer {
  margin: 0;
  padding: 0.5rem;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: 12px;
}

.drawer-enter-active,
.drawer-leave-active {
  transition: background-color 220ms ease-out;
}

.drawer-enter-active .drawer,
.drawer-leave-active .drawer {
  transition: transform 260ms cubic-bezier(0.16, 1, 0.3, 1);
}

.drawer-enter-from,
.drawer-leave-to {
  background-color: rgba(26, 28, 29, 0);
}

.drawer-enter-from .drawer,
.drawer-leave-to .drawer {
  transform: translateX(100%);
}

@media (prefers-reduced-motion: reduce) {
  .drawer-enter-active .drawer,
  .drawer-leave-active .drawer {
    transition: none;
  }
}
</style>
