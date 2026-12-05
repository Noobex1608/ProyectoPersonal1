import { beforeEach, describe, expect, it, vi } from 'vitest'

const suggestPriority = vi.fn()
vi.mock('../services/gemini', () => ({ suggestPriority }))

const { useSmartPriority } = await import('./useSmartPriority')

describe('useSmartPriority', () => {
  beforeEach(() => {
    suggestPriority.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('guarda la sugerencia y marca la carga mientras espera', async () => {
    let resolve!: (value: unknown) => void
    suggestPriority.mockReturnValue(new Promise(r => { resolve = r }))
    const { suggest, isSuggesting, suggestion, error } = useSmartPriority()

    const pending = suggest('Examen de cálculo', '2027-03-11')
    expect(isSuggesting.value).toBe(true)

    resolve({ suggested: 'urgent', reasoning: 'Vence mañana', confidence: 0.9 })
    await pending

    expect(isSuggesting.value).toBe(false)
    expect(suggestion.value).toEqual({ suggested: 'urgent', reasoning: 'Vence mañana', confidence: 0.9 })
    expect(error.value).toBeNull()
    expect(suggestPriority).toHaveBeenCalledWith('Examen de cálculo', '2027-03-11', undefined)
  })

  it('muestra el mensaje del error, p. ej. el del límite diario', async () => {
    suggestPriority.mockRejectedValue(new Error('Llegaste al límite diario de uso de IA.'))
    const { suggest, isSuggesting, suggestion, error } = useSmartPriority()

    await suggest('Tarea')

    expect(error.value).toBe('Llegaste al límite diario de uso de IA.')
    expect(suggestion.value).toBeNull()
    expect(isSuggesting.value).toBe(false)
  })

  it('clear borra sugerencia y error', async () => {
    suggestPriority.mockRejectedValue('fallo raro')
    const { suggest, clear, error, suggestion } = useSmartPriority()
    await suggest('Tarea')
    expect(error.value).toBe('Error al sugerir prioridad')

    clear()
    expect(error.value).toBeNull()
    expect(suggestion.value).toBeNull()
  })
})
