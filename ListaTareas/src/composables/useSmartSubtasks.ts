import { ref } from 'vue'
import { useAIError } from './useAIError'
import { generateSubtasks } from '../services/gemini'

export interface Subtask {
  title: string
  description: string
  estimatedTime: string
  order: number
}

export function useSmartSubtasks() {
  const isGenerating = ref(false)
  const subtasks = ref<Subtask[]>([])
  const { error, errorInfo, setError, clearError } = useAIError()

  const generate = async (taskTitle: string, taskDescription?: string) => {
    isGenerating.value = true
    clearError()
    subtasks.value = []
    
    try {
      const generated = await generateSubtasks(taskTitle, taskDescription)
      subtasks.value = generated
    } catch (err) {
      setError(err, 'No se pudieron generar las subtareas')
    } finally {
      isGenerating.value = false
    }
  }

  const clear = () => {
    subtasks.value = []
    clearError()
  }

  return {
    subtasks,
    isGenerating,
    error,
    errorInfo,
    generate,
    clear
  }
}
