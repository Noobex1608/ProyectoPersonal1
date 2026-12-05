import { onBeforeUnmount, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useTodosStore } from '@/stores/todos'
import { badgeCount } from '@/utils/pwa'

/**
 * El número del icono de la app: entregas atrasadas o de hoy. Lo muestran Chrome
 * en Android y en escritorio con la app instalada; en el resto no hace nada.
 * Se actualiza mientras la app está abierta (al cargar tareas, al cambiarlas y
 * al volver a ella, por si cambió el día).
 */
export function useAppBadge() {
  const supported = typeof navigator !== 'undefined' && 'setAppBadge' in navigator
  if (!supported) return

  const authStore = useAuthStore()
  const todosStore = useTodosStore()
  const tick = ref(0)

  function apply(count: number) {
    const request = count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge()
    request.catch(() => {})
  }

  watch(
    () => [authStore.user?.id, todosStore.todos, tick.value] as const,
    ([userId, todos]) => apply(userId ? badgeCount(todos) : 0),
    { deep: true, immediate: true }
  )

  const refresh = () => {
    if (document.visibilityState === 'visible') tick.value++
  }
  document.addEventListener('visibilitychange', refresh)
  // Si la app se queda abierta, la cuenta se rehace cada media hora (cambio de día incluido)
  const interval = setInterval(refresh, 30 * 60 * 1000)

  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', refresh)
    clearInterval(interval)
  })
}
