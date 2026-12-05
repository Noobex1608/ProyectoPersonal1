import { ref } from 'vue'
import { useAIError } from './useAIError'
import { expandTask } from '../services/gemini'

export interface ExpandedTask {
  title: string
  description: string
  suggestedTags: string[]
  estimatedDuration: string
  detailedSteps: string[]
}

export function useTaskExpander() {
  const isExpanding = ref(false)
  const expandedTask = ref<ExpandedTask | null>(null)
  const { error, errorInfo, setError, clearError } = useAIError()

  const expand = async (vagueTask: string) => {
    isExpanding.value = true
    clearError()
    expandedTask.value = null
    
    try {
      const result = await expandTask(vagueTask)
      expandedTask.value = result
    } catch (err) {
      setError(err, 'No se pudo expandir la tarea')
    } finally {
      isExpanding.value = false
    }
  }

  const clear = () => {
    expandedTask.value = null
    clearError()
  }

  return {
    expandedTask,
    isExpanding,
    error,
    errorInfo,
    expand,
    clear
  }
}
