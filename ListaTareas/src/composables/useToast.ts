import { ref } from 'vue'
import { OFFLINE_SAVE_MESSAGE, isNetworkError } from '@/utils/networkError'

export type ToastType = 'success' | 'error' | 'info' | 'warning'

interface ToastOptions {
  type?: ToastType
  duration?: number
}

export interface Toast {
  id: number
  message: string
  type: ToastType
}

// Los errores se quedan más tiempo: suelen pedir que el usuario haga algo
const DEFAULT_DURATION: Record<ToastType, number> = {
  success: 3500,
  info: 4000,
  warning: 5000,
  error: 6000
}

// Más avisos a la vez tapan la pantalla; el más antiguo deja sitio al nuevo
const MAX_VISIBLE = 4

// Al reanudar tras pasar el cursor, deja al menos este tiempo para terminar de leer
const MIN_RESUME = 1500

interface Timer {
  handle: ReturnType<typeof setTimeout> | null
  remaining: number
  startedAt: number
}

const toasts = ref<Toast[]>([])
const timers = new Map<number, Timer>()
let toastId = 0

function clearTimer(id: number) {
  const timer = timers.get(id)
  if (timer?.handle) clearTimeout(timer.handle)
  timers.delete(id)
}

function schedule(id: number, ms: number) {
  clearTimer(id)
  if (ms <= 0) return
  timers.set(id, {
    handle: setTimeout(() => remove(id), ms),
    remaining: ms,
    startedAt: Date.now()
  })
}

function remove(id: number) {
  clearTimer(id)
  const index = toasts.value.findIndex(t => t.id === id)
  if (index !== -1) {
    toasts.value.splice(index, 1)
  }
}

function show(message: string, options: ToastOptions = {}) {
  const type = options.type ?? 'info'
  // Sin red, cualquier fallo es por eso: se dice claro en vez del texto técnico o genérico
  if (type === 'error' && isNetworkError(message)) message = OFFLINE_SAVE_MESSAGE
  const duration = options.duration ?? DEFAULT_DURATION[type]

  // El mismo aviso repetido no se apila: se reinicia el que ya está
  const existing = toasts.value.find(t => t.message === message && t.type === type)
  if (existing) {
    schedule(existing.id, duration)
    return existing.id
  }

  const id = toastId++
  toasts.value.push({ id, message, type })
  schedule(id, duration)

  const overflow = toasts.value.slice(0, Math.max(0, toasts.value.length - MAX_VISIBLE))
  overflow.forEach(t => remove(t.id))

  return id
}

function pauseAll() {
  const now = Date.now()
  timers.forEach(timer => {
    if (!timer.handle) return
    clearTimeout(timer.handle)
    timer.handle = null
    timer.remaining -= now - timer.startedAt
  })
}

function resumeAll() {
  timers.forEach((timer, id) => {
    if (timer.handle) return
    timer.startedAt = Date.now()
    timer.remaining = Math.max(timer.remaining, MIN_RESUME)
    timer.handle = setTimeout(() => remove(id), timer.remaining)
  })
}

function clear() {
  timers.forEach((_, id) => clearTimer(id))
  toasts.value = []
}

export function useToast() {
  return {
    toasts,
    show,
    success: (message: string, duration?: number) => show(message, { type: 'success', duration }),
    error: (message: string, duration?: number) => show(message, { type: 'error', duration }),
    info: (message: string, duration?: number) => show(message, { type: 'info', duration }),
    warning: (message: string, duration?: number) => show(message, { type: 'warning', duration }),
    remove,
    clear,
    pauseAll,
    resumeAll
  }
}
