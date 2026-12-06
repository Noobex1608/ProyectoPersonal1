import { onBeforeUnmount, watch, type WatchSource } from 'vue'

/**
 * Mantiene la pantalla encendida mientras `active` sea verdadero (p. ej. con el
 * Pomodoro en marcha). El navegador suelta el bloqueo al cambiar de app o de
 * pestaña, así que se vuelve a pedir al regresar. Donde no existe (navegadores
 * viejos) no hace nada.
 */
export function useWakeLock(active: WatchSource<boolean>) {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return

  let sentinel: WakeLockSentinel | null = null
  let wanted = false

  async function acquire() {
    if (!wanted || sentinel || document.visibilityState !== 'visible') return
    try {
      sentinel = await navigator.wakeLock.request('screen')
      sentinel.addEventListener('release', () => {
        sentinel = null
      })
      // Si mientras tanto se paró el Pomodoro, se suelta enseguida
      if (!wanted) release()
    } catch {
      // Batería baja o permiso denegado: el Pomodoro sigue igual
    }
  }

  function release() {
    const current = sentinel
    sentinel = null
    current?.release().catch(() => {})
  }

  function onVisible() {
    if (document.visibilityState === 'visible') void acquire()
  }

  watch(
    active,
    on => {
      wanted = on
      if (on) void acquire()
      else release()
    },
    { immediate: true }
  )

  document.addEventListener('visibilitychange', onVisible)
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisible)
    wanted = false
    release()
  })
}
