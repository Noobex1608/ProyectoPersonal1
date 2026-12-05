import { geminiGenerateContent, geminiEmbedContent, AIDailyLimitError } from './aiProxy'
import {
  dailySummaryPrompt,
  examPrompt,
  expandTaskPrompt,
  pdfAnalysisPrompt,
  pdfQuestionPrompt,
  priorityPrompt,
  productivityPrompt,
  resourcesPrompt,
  studyTopicPrompt,
  subtasksPrompt,
  tagsPrompt,
  timeConflictsPrompt,
} from './prompts'

/**
 * Servicio de Gemini. Todas las llamadas pasan por la Edge Function `ai-proxy`,
 * así que la clave de API nunca llega al navegador. Los textos de los prompts
 * están en `prompts.ts`.
 */

const TEXT_MODEL = 'gemini-2.5-flash'
const EMBEDDING_MODEL = 'gemini-embedding-001'

/** Genera texto con Gemini y devuelve la respuesta tal cual. */
async function generate(prompt: string): Promise<string> {
  const data = await geminiGenerateContent(TEXT_MODEL, prompt)
  const parts: Array<{ text?: string }> = data?.candidates?.[0]?.content?.parts ?? []
  return parts.map(part => part.text ?? '').join('')
}

/** Extrae el primer objeto JSON de una respuesta, o `null` si no hay ninguno. */
function extractJSON(text: string): any | null {
  const match = text.match(/\{[\s\S]*\}/)
  return match ? JSON.parse(match[0]) : null
}

/** Genera y devuelve el JSON de la respuesta; lanza `errorMessage` si no viene JSON. */
async function generateJSON(prompt: string, errorMessage: string): Promise<any> {
  const parsed = extractJSON(await generate(prompt))
  if (parsed === null) throw new Error(errorMessage)
  return parsed
}

/**
 * Ejecuta una llamada y unifica el manejo de errores: el límite diario se
 * propaga tal cual y el resto se registra y se reemplaza por un mensaje
 * legible, conservando el original en `cause` para poder leer su `status`.
 */
async function guarded<T>(task: () => Promise<T>, logLabel: string, userMessage: string): Promise<T> {
  try {
    return await task()
  } catch (error) {
    if (error instanceof AIDailyLimitError) throw error
    console.error(`${logLabel}:`, error)
    throw Object.assign(new Error(userMessage), { cause: error })
  }
}

// ============================================
// Tareas
// ============================================

export async function analyzeProductivity(taskData: any) {
  return generateJSON(productivityPrompt(taskData), 'No se pudo obtener análisis')
}

export async function generateSubtasks(taskTitle: string, taskDescription?: string) {
  const parsed = await generateJSON(subtasksPrompt(taskTitle, taskDescription), 'No se pudieron generar subtareas')
  return parsed.subtasks
}

export async function suggestPriority(taskTitle: string, dueDate?: string, description?: string) {
  return generateJSON(priorityPrompt(taskTitle, dueDate, description), 'No se pudo sugerir prioridad')
}

export async function expandTask(vagueTask: string) {
  return generateJSON(expandTaskPrompt(vagueTask), 'No se pudo expandir la tarea')
}

export async function generateDailySummary(summaryData: any) {
  return generateJSON(dailySummaryPrompt(summaryData), 'No se pudo generar resumen')
}

export async function detectTimeConflicts(potentialConflicts: any[]) {
  const parsed = extractJSON(await generate(timeConflictsPrompt(potentialConflicts)))
  return parsed?.conflicts ?? []
}

export async function suggestTags(taskTitle: string, taskDescription?: string, existingTags: string[] = []) {
  const parsed = extractJSON(await generate(tagsPrompt(taskTitle, taskDescription, existingTags)))
  return parsed?.tags ?? []
}

// ============================================
// Modo estudio
// ============================================

/** Explica un tema libre. Si la respuesta no trae JSON, la usa como explicación. */
export async function studyTopic(topic: string) {
  return guarded(async () => {
    const text = await generate(studyTopicPrompt(topic))
    return extractJSON(text) ?? { explanation: text, keyPoints: [], examples: [] }
  }, 'Error estudiando tema', 'No se pudo obtener explicación del tema')
}

/** Genera un examen basado en el contenido estudiado. */
export async function generateExamFromContent(params: {
  topic: string
  content: string
  difficulty?: 'easy' | 'medium' | 'hard'
  questionCount?: number
}) {
  const { topic, content, difficulty = 'medium', questionCount = 10 } = params
  return guarded(
    () => generateJSON(examPrompt({ topic, content, difficulty, questionCount }), 'No se pudo generar el examen correctamente'),
    'Error generando examen',
    'No se pudo generar el examen',
  )
}

// ====================================
// RAG (Retrieval Augmented Generation)
// ====================================

/** Vector (embedding) de un texto, para la búsqueda en `pdf_chunks`. */
export async function generateEmbedding(text: string): Promise<number[]> {
  return guarded(async () => {
    const data = await geminiEmbedContent(EMBEDDING_MODEL, text)
    return (data?.embedding?.values ?? []) as number[]
  }, 'Error generando embedding', 'No se pudo generar el embedding del texto')
}

/**
 * Análisis preliminar de un PDF a partir de sus primeros fragmentos.
 * El usuario puede hacer preguntas concretas después con `answerQuestionWithRAG`.
 */
export async function analyzePDFWithRAG(chunks: string[], fileName: string): Promise<any> {
  const sampleText = chunks.slice(0, 5).join('\n\n')
  return guarded(
    () => generateJSON(pdfAnalysisPrompt(fileName, chunks.length, sampleText), 'No se pudo analizar el PDF correctamente'),
    'Error analizando PDF con RAG',
    'No se pudo analizar el contenido del PDF. Verifica que el archivo no esté dañado y contenga texto legible.',
  )
}

/** Responde una pregunta usando solo los fragmentos relevantes del PDF. */
export async function answerQuestionWithRAG(
  question: string,
  relevantChunks: Array<{ content: string; similarity: number }>
): Promise<string> {
  const context = relevantChunks
    .map((chunk, i) => `[Sección ${i + 1}] ${chunk.content}`)
    .join('\n\n')
  return guarded(
    () => generate(pdfQuestionPrompt(question, context)),
    'Error respondiendo pregunta con RAG',
    'No se pudo generar la respuesta',
  )
}

/** Recursos educativos recomendados para un tema. */
export async function searchEducationalResources(topic: string): Promise<{
  videos: Array<{ title: string; description: string; url: string }>
  documents: Array<{ title: string; description: string; type: string }>
  websites: Array<{ title: string; description: string; url: string }>
}> {
  return guarded(
    () => generateJSON(resourcesPrompt(topic), 'No se pudo parsear la respuesta de recursos'),
    'Error buscando recursos educativos',
    'No se pudieron obtener recursos educativos',
  )
}
