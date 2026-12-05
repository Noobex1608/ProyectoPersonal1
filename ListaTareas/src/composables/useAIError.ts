import { computed, ref } from 'vue'
import { classifyAIError, type AIErrorInfo } from '@/services/aiErrors'

/**
 * Estado de error de una función de IA. `error` es el texto en una línea
 * (compatible con lo que ya mostraban las vistas) y `errorInfo` trae el tipo
 * para que `AIErrorNotice` muestre el aviso adecuado.
 */
export function useAIError() {
  const errorInfo = ref<AIErrorInfo | null>(null)

  const error = computed(() => {
    const info = errorInfo.value
    return info ? `${info.title}. ${info.message}` : null
  })

  function setError(err: unknown, fallback: string) {
    errorInfo.value = classifyAIError(err, fallback)
    console.error(`${fallback}:`, err)
  }

  function clearError() {
    errorInfo.value = null
  }

  return { error, errorInfo, setError, clearError }
}
