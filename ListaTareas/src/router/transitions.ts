import { nextTick } from 'vue'
import type { Router } from 'vue-router'

/**
 * Transición entre páginas con la View Transitions API (Chrome, Samsung
 * Internet, Edge y Safari 18+; en el resto se cambia de página sin más). La
 * página entra deslizándose desde el lado hacia el que se va, según el orden
 * del menú; la barra de navegación, el Pomodoro y los avisos se quedan quietos
 * (tienen su propio view-transition-name). Animaciones en style.css.
 */

// Orden del menú: ir hacia la derecha desliza en un sentido; hacia la izquierda, en el otro
const ORDER = ['dashboard', 'todos', 'study-mode', 'concept-explanation', 'expenses', 'categories', 'profile']

// Si la página nueva tarda en pintarse, no se deja la pantalla congelada
const MAX_WAIT_MS = 1000

export function installPageTransitions(router: Router) {
  if (typeof document === 'undefined' || !('startViewTransition' in document)) return

  let finish: (() => void) | null = null

  router.beforeResolve((to, from) => {
    // La primera carga y los cambios solo de la URL (filtros, ?new=1) no se animan
    if (!from.matched.length || to.path === from.path) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const fromIndex = ORDER.indexOf(String(from.name))
    const toIndex = ORDER.indexOf(String(to.name))
    const root = document.documentElement
    root.dataset.nav = fromIndex !== -1 && toIndex !== -1 && toIndex < fromIndex ? 'back' : 'forward'

    return new Promise<void>(resolve => {
      const transition = document.startViewTransition(
        () =>
          new Promise<void>(done => {
            finish = done
            setTimeout(done, MAX_WAIT_MS)
            // La foto de la página vieja ya está hecha: sigue la navegación
            resolve()
          })
      )
      transition.ready.catch(() => {})
      transition.finished.finally(() => delete root.dataset.nav)
    })
  })

  router.afterEach(async () => {
    const done = finish
    if (!done) return
    finish = null
    // La página nueva ya está en el DOM: se anima hacia ella
    await nextTick()
    done()
  })

  router.onError(() => {
    finish?.()
    finish = null
  })
}
