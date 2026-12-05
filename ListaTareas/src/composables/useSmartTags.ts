import { ref } from 'vue'
import { useAIError } from './useAIError'
import { storeToRefs } from 'pinia'
import { useTagsStore } from '../stores/tags'
import { suggestTags } from '../services/gemini'

export function useSmartTags() {
  const tagsStore = useTagsStore()
  const { tags } = storeToRefs(tagsStore)
  
  const isSuggesting = ref(false)
  const suggestedTags = ref<string[]>([])
  const { error, errorInfo, setError, clearError } = useAIError()

  const suggest = async (taskTitle: string, taskDescription?: string) => {
    isSuggesting.value = true
    clearError()
    suggestedTags.value = []
    
    try {
      // Pasar etiquetas existentes como contexto
      const existingTags = tags.value.map(t => t.name)
      const suggestions = await suggestTags(taskTitle, taskDescription, existingTags)
      suggestedTags.value = suggestions
    } catch (err) {
      setError(err, 'No se pudieron sugerir etiquetas')
    } finally {
      isSuggesting.value = false
    }
  }

  const clear = () => {
    suggestedTags.value = []
    clearError()
  }

  return {
    suggestedTags,
    isSuggesting,
    error,
    errorInfo,
    suggest,
    clear
  }
}
