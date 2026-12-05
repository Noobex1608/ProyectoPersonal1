import { ref } from 'vue'
import { useAIError } from './useAIError'
import { storeToRefs } from 'pinia'
import { useTodosStore } from '../stores/todos'
import { detectTimeConflicts } from '../services/gemini'
import { findConflictCandidates } from '../utils/conflicts'

export interface TimeConflict {
  date: string
  tasks: {
    id: string
    title: string
    priority: string
  }[]
  reason: string
  suggestion: string
}

export function useTimeConflictDetector() {
  const todosStore = useTodosStore()
  const { todos } = storeToRefs(todosStore)
  
  const isDetecting = ref(false)
  const conflicts = ref<TimeConflict[]>([])
  const { error, errorInfo, setError, clearError } = useAIError()

  const detect = async () => {
    isDetecting.value = true
    clearError()
    conflicts.value = []
    
    try {
      // Días con 3 o más tareas pendientes: candidatos a conflicto para la IA
      const potentialConflicts = findConflictCandidates(todos.value)

      if (potentialConflicts.length > 0) {
        const detected = await detectTimeConflicts(potentialConflicts)
        conflicts.value = detected
      }
      
    } catch (err) {
      setError(err, 'No se pudieron revisar los conflictos')
    } finally {
      isDetecting.value = false
    }
  }

  return {
    conflicts,
    isDetecting,
    error,
    errorInfo,
    detect
  }
}
