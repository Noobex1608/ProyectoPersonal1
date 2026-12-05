import { onBeforeUnmount, onMounted } from 'vue'

/**
 * Llama a `handler` al pulsar Escape mientras el componente está montado.
 * Con `when`, solo si devuelve true (p. ej. «el menú está abierto»).
 */
export function useEscapeKey(handler: () => void, when: () => boolean = () => true) {
  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || !when()) return
    event.preventDefault()
    handler()
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
}
