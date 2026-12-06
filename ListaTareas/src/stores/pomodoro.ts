import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

/**
 * Pomodoro compartido por toda la app: vive en un store para que siga
 * corriendo al cambiar de página. El tiempo se calcula desde una marca
 * de fin, así no se desfasa si la pestaña queda en segundo plano, y se
 * guarda en localStorage para sobrevivir a una recarga.
 */

export type PomodoroPhase = 'focus' | 'short-break' | 'long-break'

const DURATIONS: Record<PomodoroPhase, number> = {
  focus: 25 * 60,
  'short-break': 5 * 60,
  'long-break': 15 * 60
}

const STORAGE_KEY = 'apunta:pomodoro'

interface Persisted {
  phase: PomodoroPhase
  running: boolean
  endsAt: number | null
  remaining: number
  completed: number
  label: string | null
}

export const usePomodoroStore = defineStore('pomodoro', () => {
  const phase = ref<PomodoroPhase>('focus')
  const running = ref(false)
  const endsAt = ref<number | null>(null)
  const remaining = ref(DURATIONS.focus)
  // Bloques de estudio completados en el ciclo actual (0 a 4)
  const completed = ref(0)
  // Lo que se está estudiando, para mostrarlo en la barra fuera del Modo Estudio
  const label = ref<string | null>(null)

  let ticker: ReturnType<typeof setInterval> | null = null

  const total = computed(() => DURATIONS[phase.value])
  const progress = computed(() => 1 - remaining.value / total.value)
  const isBreak = computed(() => phase.value !== 'focus')
  // Iniciado: corriendo o en pausa con tiempo ya consumido
  const started = computed(() => running.value || remaining.value < total.value)
  const cycleBlock = computed(() => Math.min(completed.value + (isBreak.value ? 0 : 1), 4))
  const phaseLabel = computed(() => {
    if (phase.value === 'focus') return 'Estudio'
    if (phase.value === 'long-break') return 'Descanso largo'
    return 'Descanso'
  })
  const display = computed(() => {
    const m = Math.floor(remaining.value / 60)
    const s = remaining.value % 60
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  })

  function persist() {
    const data: Persisted = {
      phase: phase.value,
      running: running.value,
      endsAt: endsAt.value,
      remaining: remaining.value,
      completed: completed.value,
      label: label.value
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    } catch {
      // Sin almacenamiento disponible: el temporizador sigue funcionando en memoria
    }
  }

  function tick() {
    if (!running.value || endsAt.value === null) return
    const left = Math.max(0, Math.round((endsAt.value - Date.now()) / 1000))
    remaining.value = left
    if (left === 0) advance()
  }

  function startTicker() {
    if (ticker) return
    ticker = setInterval(tick, 1000)
  }

  function stopTicker() {
    if (ticker) {
      clearInterval(ticker)
      ticker = null
    }
  }

  function notify(message: string) {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    const options = { body: message, icon: '/pwa-192x192.png', tag: 'apunta-pomodoro' }
    // En Android solo se pueden mostrar desde el service worker; en escritorio vale cualquiera
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration()
        .then(reg => {
          if (reg) return reg.showNotification('Apunta', options)
          new Notification('Apunta', options)
        })
        .catch(() => {})
      return
    }
    try {
      new Notification('Apunta', options)
    } catch {
      // Sin forma de notificar: el aviso queda en la barra del Pomodoro
    }
  }

  // Pasa a la siguiente fase al llegar a cero y la deja en pausa
  function advance() {
    if (phase.value === 'focus') {
      completed.value += 1
      phase.value = completed.value >= 4 ? 'long-break' : 'short-break'
      notify(completed.value >= 4 ? 'Ciclo completo: tómate 15 minutos.' : 'Bloque terminado: descansa 5 minutos.')
    } else {
      if (phase.value === 'long-break') completed.value = 0
      phase.value = 'focus'
      notify('Fin del descanso: vuelve al estudio.')
    }
    remaining.value = DURATIONS[phase.value]
    endsAt.value = null
    running.value = false
    stopTicker()
    persist()
  }

  function start() {
    if (running.value) return
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {})
    }
    endsAt.value = Date.now() + remaining.value * 1000
    running.value = true
    startTicker()
    persist()
  }

  function pause() {
    if (!running.value) return
    tick()
    running.value = false
    endsAt.value = null
    stopTicker()
    persist()
  }

  function toggle() {
    if (running.value) pause()
    else start()
  }

  // Salta a la siguiente fase sin esperar
  function skip() {
    advance()
  }

  function reset() {
    stopTicker()
    phase.value = 'focus'
    running.value = false
    endsAt.value = null
    remaining.value = DURATIONS.focus
    completed.value = 0
    persist()
  }

  function setLabel(value: string | null) {
    label.value = value
    persist()
  }

  function restore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) return
      const data = JSON.parse(raw) as Persisted
      phase.value = data.phase in DURATIONS ? data.phase : 'focus'
      completed.value = Math.min(Math.max(data.completed ?? 0, 0), 4)
      label.value = data.label ?? null
      if (data.running && data.endsAt) {
        endsAt.value = data.endsAt
        running.value = true
        remaining.value = Math.max(0, Math.round((data.endsAt - Date.now()) / 1000))
        if (remaining.value === 0) advance()
        else startTicker()
      } else {
        remaining.value = Math.min(Math.max(data.remaining ?? DURATIONS[phase.value], 0), DURATIONS[phase.value])
      }
    } catch {
      // Datos dañados: se empieza de cero
    }
  }

  restore()

  return {
    phase,
    running,
    remaining,
    completed,
    label,
    total,
    progress,
    isBreak,
    started,
    cycleBlock,
    phaseLabel,
    display,
    start,
    pause,
    toggle,
    skip,
    reset,
    setLabel
  }
})
