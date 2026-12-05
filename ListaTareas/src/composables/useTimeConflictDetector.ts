import { ref } from 'vue'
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
  const error = ref<string | null>(null)

  const detect = async () => {
    isDetecting.value = true
    error.value = null
    conflicts.value = []
    
    try {
      // Días con 3 o más tareas pendientes: candidatos a conflicto para la IA
      const potentialConflicts = findConflictCandidates(todos.value)

      if (potentialConflicts.length > 0) {
        const detected = await detectTimeConflicts(potentialConflicts)
        conflicts.value = detected
      }
      
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Error al detectar conflictos'
      console.error('Error detectando conflictos:', err)
    } finally {
      isDetecting.value = false
    }
  }

  return {
    conflicts,
    isDetecting,
    error,
    detect
  }
}
