import { ref } from 'vue'
import { useAIError } from './useAIError'
import { suggestPriority } from '../services/gemini'

export type Priority = 'urgent' | 'high' | 'medium' | 'low'

export interface PrioritySuggestion {
  suggested: Priority
  reasoning: string
  confidence: number
}

export function useSmartPriority() {
  const isSuggesting = ref(false)
  const suggestion = ref<PrioritySuggestion | null>(null)
  const { error, errorInfo, setError, clearError } = useAIError()

  const suggest = async (taskTitle: string, dueDate?: string, description?: string) => {
    isSuggesting.value = true
    clearError()
    suggestion.value = null
    
    try {
      const result = await suggestPriority(taskTitle, dueDate, description)
      suggestion.value = result
    } catch (err) {
      setError(err, 'No se pudo sugerir la prioridad')
    } finally {
      isSuggesting.value = false
    }
  }

  const clear = () => {
    suggestion.value = null
    clearError()
  }

  return {
    suggestion,
    isSuggesting,
    error,
    errorInfo,
    suggest,
    clear
  }
}
