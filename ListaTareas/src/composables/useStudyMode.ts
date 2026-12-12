/**
 * Composable para gestión del Modo Estudio
 * Sistema de respaldo: Groq (primario) → Gemini (fallback). Ambos pasan por
 * la Edge Function `ai-proxy`, que aplica el límite diario por usuario.
 */

import { computed, ref } from 'vue'
import {
  studyTopicWithGroq,
  generateMindMapWithGroq,
  generateExamWithGroq,
  type MindMapDetail,
  type MindMapSource,
  analyzePDFWithGroq,
  answerQuestionWithGroq,
  GroqError
} from '@/services/groq'
import { 
  searchEducationalResources,
  studyTopic as studyTopicWithGemini,
  generateExamFromContent as generateExamWithGemini,
  analyzePDFWithRAG,
  answerQuestionWithRAG,
  generateEmbedding
} from '@/services/gemini'
import { AIDailyLimitError } from '@/services/aiProxy'
import { classifyAIError, type AIErrorInfo } from '@/services/aiErrors'
import { withFallback } from '@/services/aiFallback'
import { splitTextIntoChunks } from '@/utils/text'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth'
import { logger } from '@/utils/logger'
import { mindMapSourceKey, type MindMapNode } from '@/utils/mindmap'
import {
  deleteSavedMindMap,
  findSavedMindMap,
  listSavedMindMaps,
  saveMindMap,
  type MindMapSourceType,
  type SavedMindMap
} from '@/services/mindMaps'

export interface FreeStudyContent {
  explanation: string
  keyPoints: string[]
  examples?: string[]
}

export interface CurrentMindMap {
  tree: MindMapNode
  source: MindMapSourceType
  /** Tema o nombre del PDF con el que se guarda */
  sourceText: string
  title: string
  savedId: string | null
  savedAt: string | null
  /** true si se abrió de los guardados en vez de pedirlo a la IA */
  fromSaved: boolean
}

export interface PDFAnalysis {
  fileName: string
  summary: string
  mainTopics: string[]
  keyConcepts: {
    term: string
    definition: string
  }[]
  explanation: string
}

export interface ExamQuestion {
  id: number
  type: 'multiple-choice' | 'true-false' | 'short-answer' | 'essay'
  question: string
  options?: string[] // Para multiple-choice
  correctAnswer: string | string[]
  explanation: string
  difficulty: 'easy' | 'medium' | 'hard'
  points: number
}

export interface Exam {
  id: string
  topic: string
  source: 'free' | 'pdf'
  questions: ExamQuestion[]
  totalPoints: number
  timeLimit?: number // en minutos
  createdAt: string
}

export interface ExamResult {
  examId: string
  score: number
  percentage: number
  answeredQuestions: number
  correctAnswers: number
  incorrectAnswers: number
  details: {
    questionId: number
    userAnswer: string | string[]
    correctAnswer: string | string[]
    isCorrect: boolean
    points: number
  }[]
  completedAt: string
}

export interface ExamHistory {
  id: string
  topic: string
  date: string
  score: number
  totalQuestions: number
}

export interface EducationalResources {
  videos: Array<{ title: string; description: string; url: string }>
  documents: Array<{ title: string; description: string; type: string }>
  websites: Array<{ title: string; description: string; url: string }>
}

export interface PomodoroSession {
  isActive: boolean
  isPaused: boolean
  isBreak: boolean
  timeRemaining: number // segundos
  sessionCount: number
}

export function useStudyMode() {
  const authStore = useAuthStore()

  // Estados
  const loadingFreeStudy = ref(false)
  const loadingPDF = ref(false)
  const loadingExam = ref(false)
  const loadingResources = ref(false)
  const loadingMindMap = ref(false)
  // Errores clasificados (límite diario, saturación, sin conexión…) para AIErrorNotice
  const errorFreeStudy = ref<AIErrorInfo | null>(null)
  const errorPDF = ref<AIErrorInfo | null>(null)
  const errorExam = ref<AIErrorInfo | null>(null)
  const errorMindMap = ref<AIErrorInfo | null>(null)

  // Contenidos
  const freeStudyContent = ref<FreeStudyContent | null>(null)
  const pdfAnalysis = ref<PDFAnalysis | null>(null)
  const currentExam = ref<Exam | null>(null)
  const currentExamResult = ref<ExamResult | null>(null)
  const examHistory = ref<ExamHistory[]>([])
  const educationalResources = ref<EducationalResources | null>(null)
  const currentMindMap = ref<CurrentMindMap | null>(null)
  const savedMindMaps = ref<SavedMindMap[]>([])
  // Cómo se pidió cada mapa en esta sesión, para reintentar o generarlo de nuevo con el mismo material
  type MindMapBuild = { source: MindMapSourceType; sourceText: string; title: string; material: () => MindMapSource; detail: MindMapDetail }
  const mindMapBuilds = new Map<string, MindMapBuild>()
  let lastMindMapBuild: MindMapBuild | null = null
  const buildKey = (source: MindMapSourceType, text: string) => `${source}:${mindMapSourceKey(text)}`
  
  // Pomodoro
  const pomodoroSession = ref<PomodoroSession>({
    isActive: false,
    isPaused: false,
    isBreak: false,
    timeRemaining: 25 * 60, // 25 minutos
    sessionCount: 0
  })
  let pomodoroTimer: number | null = null

  /**
   * Estudiar un tema libre con respaldo automático
   * Intenta con Groq primero; si falla, usa Gemini
   */
  async function studyFreeTopic(topic: string): Promise<void> {
    loadingFreeStudy.value = true
    errorFreeStudy.value = null
    freeStudyContent.value = null

    try {
      // Intentar primero con Groq (más rápido)
      logger.debug('🚀 Intentando generar con Groq...')
      const result = await studyTopicWithGroq(topic)
      logger.debug('✅ Generado con Groq exitosamente')
      freeStudyContent.value = result
    } catch (groqError) {
      if (groqError instanceof AIDailyLimitError) {
        errorFreeStudy.value = classifyAIError(groqError, 'No se pudo generar la explicación')
        return
      }
      // Si falla Groq, usar Gemini como respaldo
      if (groqError instanceof GroqError && groqError.isRateLimitError) {
        console.warn('⚠️ Límite de Groq alcanzado, cambiando a Gemini...')
      } else {
        console.warn('⚠️ Error con Groq, cambiando a Gemini...', groqError)
      }
      
      try {
        freeStudyContent.value = await studyTopicWithGemini(topic)
      } catch (geminiError) {
        errorFreeStudy.value = classifyAIError(geminiError, 'No se pudo generar la explicación')
        console.error('❌ Error con ambos servicios:', geminiError)
      }
    } finally {
      loadingFreeStudy.value = false
    }
  }

  /**
   * Analizar contenido de un PDF usando RAG
   * Divide el texto en chunks, genera embeddings y almacena en Supabase
   */
  async function analyzePDF(file: File, extractedText: string): Promise<void> {
    loadingPDF.value = true
    errorPDF.value = null
    pdfAnalysis.value = null

    try {
      logger.debug('🚀 Iniciando análisis con RAG...')
      
      // 1. Dividir texto en chunks
      const chunks = splitTextIntoChunks(extractedText, 1000, 200)
      logger.debug(`📄 Texto dividido en ${chunks.length} chunks`)

      // 2. Generar análisis preliminar (solo con muestra): Gemini y, si falla, Groq
      const analysis = await withFallback(
        () => analyzePDFWithRAG(chunks, file.name),
        () => analyzePDFWithGroq(chunks, file.name),
        'analizar el PDF'
      )
      
      // Limpiar asteriscos (negritas en Markdown) de los datos del modelo
      const cleanMainTopics = analysis.mainTopics?.map((topic: string) => 
        topic.replace(/\*\*/g, '').trim()
      ) || []
      
      const cleanKeyConcepts = analysis.keyConcepts?.map((concept: any) => ({
        term: concept.term.replace(/\*\*/g, '').trim(),
        definition: concept.definition.replace(/\*\*/g, '').trim()
      })) || []
      
      // Crear una explicación más extensa combinando todos los elementos
      let detailedExplanation = ''
      
      // Agregar resumen con más contexto del primer chunk
      detailedExplanation += '**Resumen del contenido del documento**\n\n'
      detailedExplanation += analysis.summary + '\n\n'
      
      // Agregar extracto del inicio del documento
      if (chunks.length > 0 && chunks[0]) {
        const firstChunk = chunks[0]
        const sentences = firstChunk.match(/[^.!?]+[.!?]+/g) || []
        if (sentences.length > 0) {
          detailedExplanation += sentences.slice(0, 3).join(' ') + '\n\n'
        }
      }
      
      if (cleanMainTopics.length > 0) {
        detailedExplanation += '## Temas Principales\n\n'
        cleanMainTopics.forEach((topic: string, index: number) => {
          detailedExplanation += `**Tema principal ${index + 1}**: ${topic}\n\n`
          
          // Buscar contexto relevante en múltiples chunks
          const relatedChunks = chunks.filter(chunk => 
            chunk.toLowerCase().includes(topic.toLowerCase())
          ).slice(0, 2) // Tomar hasta 2 chunks relacionados
          
          if (relatedChunks.length > 0) {
            relatedChunks.forEach((chunk) => {
              // Extraer una oración relevante que mencione el tema
              const sentences = chunk.match(/[^.!?]+[.!?]+/g) || []
              const relevantSentence = sentences.find(s => 
                s.toLowerCase().includes(topic.toLowerCase())
              ) || sentences[0]
              
              if (relevantSentence) {
                detailedExplanation += `${relevantSentence.trim()}\n\n`
              }
            })
          } else {
            // Si no encuentra el tema exacto, usar contenido general del documento
            const chunkIndex = Math.min(index, chunks.length - 1)
            const randomChunk = chunks[chunkIndex]
            if (randomChunk) {
              const sentences = randomChunk.match(/[^.!?]+[.!?]+/g) || []
              if (sentences.length > 0 && sentences[0]) {
                detailedExplanation += `${sentences[0].trim()}\n\n`
              }
            }
          }
        })
      }
      
      if (cleanKeyConcepts.length > 0) {
        detailedExplanation += '## Conceptos Clave\n\n'
        cleanKeyConcepts.forEach((concept: any) => {
          detailedExplanation += `**${concept.term}**: ${concept.definition}\n\n`
        })
      }
      
      detailedExplanation += `## Estructura del Documento\n\n`
      detailedExplanation += `El documento "${file.name}" ha sido dividido en ${chunks.length} secciones para un análisis óptimo. `
      detailedExplanation += `Puedes hacer preguntas específicas sobre cualquier parte del contenido y el sistema buscará la información más relevante para responderte.\n\n`
      
      pdfAnalysis.value = {
        ...analysis,
        mainTopics: cleanMainTopics,
        keyConcepts: cleanKeyConcepts,
        explanation: detailedExplanation
      }

      // 3. Subir PDF a Supabase Storage (organizado por usuario)
      const userId = authStore.user?.id || 'anonymous'
      const fileName = `${userId}/${Date.now()}_${file.name}`
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('study-pdfs')
        .upload(fileName, file)

      if (uploadError) {
        console.warn('⚠️ No se pudo subir el PDF a storage:', uploadError)
      }

      // 4. Guardar sesión en base de datos
      let sessionId: string | null = null
      if (authStore.user) {
        const { data: sessionData, error: sessionError } = await supabase
          .from('study_sessions')
          .insert({
            user_id: authStore.user.id,
            type: 'pdf',
            topic: file.name,
            content: JSON.stringify(analysis),
            pdf_url: uploadData?.path || null,
            uses_rag: true,
            total_chunks: chunks.length
          })
          .select()
          .single()

        if (sessionError) {
          console.warn('⚠️ Error guardando sesión:', sessionError)
        } else {
          sessionId = sessionData?.id
        }
      }

      // 5. Generar embeddings y guardar chunks (en background) usando Gemini
      logger.debug('🧠 Generando embeddings de chunks...')
      
      // Procesar chunks en lotes pequeños
      const batchSize = 5
      for (let i = 0; i < chunks.length; i += batchSize) {
        const batch = chunks.slice(i, Math.min(i + batchSize, chunks.length))
        
        await Promise.all(
          batch.map(async (chunk, localIndex) => {
            try {
              const chunkIndex = i + localIndex
              const embedding = await generateEmbedding(chunk)
              
              if (authStore.user) {
                await supabase.from('pdf_chunks').insert({
                  user_id: authStore.user.id,
                  session_id: sessionId,
                  pdf_name: file.name,
                  chunk_index: chunkIndex,
                  content: chunk,
                  embedding: embedding,
                  token_count: Math.ceil(chunk.length / 4) // Aproximación
                })
              }
              
              logger.debug(`✅ Chunk ${chunkIndex + 1}/${chunks.length} procesado`)
            } catch (chunkError) {
              console.error(`❌ Error procesando chunk ${i + localIndex}:`, chunkError)
            }
          })
        )
        
        // Pequeña pausa entre lotes para no saturar la API
        if (i + batchSize < chunks.length) {
          await new Promise(resolve => setTimeout(resolve, 1000))
        }
      }
      
      logger.debug('✨ Análisis RAG completado exitosamente')
    } catch (err) {
      errorPDF.value = classifyAIError(err, 'No se pudo analizar el PDF')
      console.error('❌ Error analizando PDF:', err)
    } finally {
      loadingPDF.value = false
    }
  }

  /**
   * Generar examen basado en contenido usando Groq con respaldo en Gemini
   */
  async function generateExam(params: {
    topic: string
    source: 'free' | 'pdf'
    content: string
    difficulty?: 'easy' | 'medium' | 'hard'
    questionCount?: number
  }): Promise<void> {
    loadingExam.value = true
    errorExam.value = null

    try {
      let exam
      let usedService = 'Groq'

      try {
        // Intento 1: Usar Groq (más rápido)
        logger.debug('Intentando generar examen con Groq...')
        exam = await generateExamWithGroq({
          topic: params.topic,
          content: params.content,
          difficulty: params.difficulty || 'medium',
          questionCount: params.questionCount || 10
        })
        logger.debug('✓ Examen generado con Groq')
      } catch (groqError) {
        if (groqError instanceof AIDailyLimitError) throw groqError
        console.warn('Groq falló, usando Gemini como respaldo:', groqError)
        usedService = 'Gemini'
        
        // Intento 2: respaldo con Gemini
        exam = await generateExamWithGemini({
          topic: params.topic,
          content: params.content,
          difficulty: params.difficulty || 'medium',
          questionCount: params.questionCount || 10
        })
        logger.debug('✓ Examen generado con Gemini (respaldo)')
      }

      currentExam.value = {
        id: `exam_${Date.now()}`,
        topic: params.topic,
        source: params.source,
        questions: exam.questions,
        totalPoints: exam.questions.reduce((sum: number, q: ExamQuestion) => sum + q.points, 0),
        timeLimit: exam.questions.length * 2, // 2 minutos por pregunta
        createdAt: new Date().toISOString()
      }

      logger.debug(`Examen creado con ${usedService}: ${exam.questions.length} preguntas, ${currentExam.value.totalPoints} puntos`)

      // Guardar examen en base de datos y obtener el UUID real
      if (authStore.user) {
        const { data: insertedExam, error: insertError } = await supabase
          .from('exams')
          .insert({
            user_id: authStore.user.id,
            topic: params.topic,
            source: params.source,
            questions: exam.questions,
            total_points: currentExam.value.totalPoints
          })
          .select()
          .single()
        
        if (insertError) {
          console.error('Error insertando examen:', insertError)
          throw insertError
        }
        
        // Actualizar el ID del examen con el UUID real de la base de datos
        if (insertedExam) {
          currentExam.value.id = insertedExam.id
        }
      }
    } catch (err) {
      errorExam.value = classifyAIError(err, 'No se pudo generar el examen')
      console.error('Error generando examen con ambos servicios:', err)
    } finally {
      loadingExam.value = false
    }
  }

  /**
   * Evaluar y enviar respuestas del examen
   */
  async function submitExam(
    examId: string,
    answers: Record<number, string | string[]>
  ): Promise<ExamResult | null> {
    if (!currentExam.value) return null

    try {
      const details: ExamResult['details'] = []
      let correctAnswers = 0
      let totalPoints = 0
      let earnedPoints = 0

      currentExam.value.questions.forEach((question) => {
        const userAnswer = answers[question.id]
        const correctAnswer = question.correctAnswer
        
        // Validar que haya respuesta
        if (!userAnswer) {
          totalPoints += question.points
          details.push({
            questionId: question.id,
            userAnswer: '',
            correctAnswer: correctAnswer || '',
            isCorrect: false,
            points: 0
          })
          return
        }
        
        // Validar que exista correctAnswer
        if (!correctAnswer) {
          console.warn(`Pregunta ${question.id} no tiene correctAnswer definida`)
          totalPoints += question.points
          details.push({
            questionId: question.id,
            userAnswer,
            correctAnswer: '',
            isCorrect: false,
            points: 0
          })
          return
        }
        
        let isCorrect = false
        if (Array.isArray(correctAnswer) && Array.isArray(userAnswer)) {
          // Respuestas múltiples
          isCorrect = correctAnswer.length === userAnswer.length &&
                     correctAnswer.every(ans => userAnswer.includes(ans))
        } else {
          // Respuesta simple - normalizar ambas respuestas
          const normalizedUser = String(userAnswer).trim().toLowerCase()
          const normalizedCorrect = String(correctAnswer).trim().toLowerCase()
          isCorrect = normalizedUser === normalizedCorrect
        }

        if (isCorrect) {
          correctAnswers++
          earnedPoints += question.points
        }

        totalPoints += question.points

        details.push({
          questionId: question.id,
          userAnswer,
          correctAnswer,
          isCorrect,
          points: isCorrect ? question.points : 0
        })
      })

      const result: ExamResult = {
        examId,
        score: earnedPoints,
        percentage: Math.round((earnedPoints / totalPoints) * 100),
        answeredQuestions: Object.keys(answers).length,
        correctAnswers,
        incorrectAnswers: currentExam.value.questions.length - correctAnswers,
        details,
        completedAt: new Date().toISOString()
      }

      currentExamResult.value = result

      // Guardar resultado en base de datos
      if (authStore.user) {
        const { error: resultError } = await supabase.from('exam_results').insert({
          user_id: authStore.user.id,
          exam_id: examId,
          score: result.score,
          percentage: result.percentage,
          correct_answers: result.correctAnswers,
          incorrect_answers: result.incorrectAnswers,
          details: result.details
        })
        
        if (resultError) {
          console.error('Error guardando resultado del examen:', resultError)
          throw resultError
        }

        // Agregar al historial
        examHistory.value.push({
          id: examId,
          topic: currentExam.value.topic,
          date: result.completedAt,
          score: result.percentage,
          totalQuestions: currentExam.value.questions.length
        })
      }

      return result
    } catch (err) {
      console.error('Error al enviar examen:', err)
      return null
    }
  }

  /**
   * Cargar historial de exámenes
   */
  async function loadExamHistory(): Promise<void> {
    if (!authStore.user) return

    try {
      const { data, error } = await supabase
        .from('exam_results')
        .select(`
          *,
          exams (
            id,
            topic,
            questions
          )
        `)
        .eq('user_id', authStore.user.id)
        .order('completed_at', { ascending: false })
        .limit(20)

      if (error) throw error

      examHistory.value = data?.map((result: any) => ({
        id: result.exam_id,
        topic: result.exams?.topic || 'Examen sin título',
        date: result.completed_at,
        score: result.percentage,
        totalQuestions: result.details?.length || 0,
        resultDetails: result.details,
        questions: result.exams?.questions || []
      })) || []
    } catch (err) {
      console.error('Error cargando historial:', err)
    }
  }

  /**
   * Obtener detalles completos de un examen
   */
  async function getExamDetails(examId: string): Promise<{
    exam: Exam | null
    result: ExamResult | null
  }> {
    if (!authStore.user) return { exam: null, result: null }

    try {
      // Obtener el examen
      const { data: examData, error: examError } = await supabase
        .from('exams')
        .select('*')
        .eq('id', examId)
        .single()

      if (examError) throw examError

      // Obtener el resultado
      const { data: resultData, error: resultError } = await supabase
        .from('exam_results')
        .select('*')
        .eq('exam_id', examId)
        .eq('user_id', authStore.user.id)
        .single()

      if (resultError) throw resultError

      const exam: Exam = {
        id: examData.id,
        topic: examData.topic,
        source: examData.source,
        questions: examData.questions,
        totalPoints: examData.total_points,
        timeLimit: examData.time_limit,
        createdAt: examData.created_at
      }

      const result: ExamResult = {
        examId: resultData.exam_id,
        score: resultData.score,
        percentage: resultData.percentage,
        answeredQuestions: resultData.details?.length || 0,
        correctAnswers: resultData.correct_answers,
        incorrectAnswers: resultData.incorrect_answers,
        details: resultData.details,
        completedAt: resultData.completed_at
      }

      return { exam, result }
    } catch (err) {
      console.error('Error obteniendo detalles del examen:', err)
      return { exam: null, result: null }
    }
  }

  /**
   * Limpiar estudio libre
   */
  function clearFreeStudy(): void {
    freeStudyContent.value = null
    errorFreeStudy.value = null
  }

  /**
   * Limpiar análisis de PDF
   */
  function clearPDFAnalysis(): void {
    pdfAnalysis.value = null
    errorPDF.value = null
  }

  /**
   * Limpiar examen actual
   */
  function clearCurrentExam(): void {
    currentExam.value = null
    currentExamResult.value = null
    errorExam.value = null
  }

  /**
   * Hacer una pregunta específica sobre el PDF usando RAG con Gemini
   * Busca los chunks relevantes y genera respuesta contextualizada
   */
  async function askQuestionAboutPDF(
    question: string, 
    pdfName: string
  ): Promise<string> {
    if (!authStore.user) {
      throw new Error('Debes iniciar sesión para hacer preguntas')
    }

    try {
      // 1. Generar embedding de la pregunta (mismo modelo que los chunks)
      const questionEmbedding = await generateEmbedding(question)

      // 2. Buscar chunks relevantes usando pgvector
      const { data: relevantChunks, error } = await supabase.rpc(
        'match_pdf_chunks',
        {
          query_embedding: questionEmbedding,
          match_user_id: authStore.user.id,
          match_pdf_name: pdfName,
          match_threshold: 0.7,
          match_count: 5
        }
      )

      if (error) {
        console.error('Error buscando chunks:', error)
        throw new Error('No se pudo buscar información relevante')
      }

      if (!relevantChunks || relevantChunks.length === 0) {
        return 'No encontré información relevante en el PDF para responder esa pregunta. Intenta reformular la pregunta o pregunta sobre otro tema del documento.'
      }

      // 3. Generar respuesta con los chunks relevantes
      const answer = await withFallback(
        () => answerQuestionWithRAG(question, relevantChunks),
        () => answerQuestionWithGroq(question, relevantChunks),
        'responder la pregunta'
      )
      
      return answer
    } catch (err) {
      console.error('Error respondiendo pregunta:', err)
      throw err instanceof Error ? err : new Error('Error al procesar la pregunta')
    }
  }

  /**
   * Buscar recursos educativos adicionales
   */
  async function fetchEducationalResources(topic: string): Promise<void> {
    loadingResources.value = true
    try {
      const resources = await searchEducationalResources(topic)
      educationalResources.value = resources
    } catch (err) {
      console.error('Error obteniendo recursos:', err)
      educationalResources.value = null
    } finally {
      loadingResources.value = false
    }
  }

  /**
   * Iniciar sesión Pomodoro
   */
  function startPomodoro() {
    if (pomodoroSession.value.isActive && !pomodoroSession.value.isPaused) return
    
    // Si no está activo, es un inicio nuevo
    if (!pomodoroSession.value.isActive) {
      pomodoroSession.value.isActive = true
      pomodoroSession.value.isBreak = false
      pomodoroSession.value.timeRemaining = 25 * 60 // 25 minutos
    }
    
    // Despausar y comenzar/continuar el timer
    pomodoroSession.value.isPaused = false
    
    pomodoroTimer = window.setInterval(() => {
      if (pomodoroSession.value.timeRemaining > 0) {
        pomodoroSession.value.timeRemaining--
      } else {
        // Terminar sesión de trabajo
        if (!pomodoroSession.value.isBreak) {
          pomodoroSession.value.sessionCount++
          // Iniciar descanso
          const isLongBreak = pomodoroSession.value.sessionCount % 4 === 0
          pomodoroSession.value.timeRemaining = isLongBreak ? 15 * 60 : 5 * 60
          pomodoroSession.value.isBreak = true
        } else {
          // Terminar descanso
          stopPomodoro()
        }
      }
    }, 1000)
  }

  /**
   * Pausar/Reanudar Pomodoro
   */
  function togglePomodoro() {
    if (!pomodoroSession.value.isActive) return
    
    if (pomodoroSession.value.isPaused) {
      // Reanudar
      startPomodoro()
    } else {
      // Pausar
      if (pomodoroTimer) {
        clearInterval(pomodoroTimer)
        pomodoroTimer = null
      }
      pomodoroSession.value.isPaused = true
    }
  }

  /**
   * Detener Pomodoro
   */
  function stopPomodoro() {
    if (pomodoroTimer) {
      clearInterval(pomodoroTimer)
      pomodoroTimer = null
    }
    pomodoroSession.value.isActive = false
    pomodoroSession.value.isPaused = false
    pomodoroSession.value.timeRemaining = 25 * 60
  }

  /**
   * Reiniciar Pomodoro
   */
  function resetPomodoro() {
    stopPomodoro()
    pomodoroSession.value.sessionCount = 0
  }
/**
   * Abre el mapa guardado de este tema o PDF; si no hay, lo pide a la IA y lo
   * guarda. Con `force` se ignora el guardado y se genera uno nuevo.
   */
  async function buildMindMap(
    source: MindMapSourceType,
    sourceText: string,
    title: string,
    material: () => MindMapSource,
    detail: MindMapDetail,
    force: boolean
  ): Promise<void> {
    const build: MindMapBuild = { source, sourceText, title, material, detail }
    mindMapBuilds.set(buildKey(source, sourceText), build)
    lastMindMapBuild = build

    loadingMindMap.value = true
    errorMindMap.value = null
    currentMindMap.value = null

    try {
      if (!force && authStore.user) {
        const saved = await findSavedMindMap(source, sourceText).catch((error: unknown) => {
          // Sin conexión o sin tabla: se genera igualmente
          logger.debug('No se pudo buscar el mapa guardado', error)
          return null
        })
        if (saved) {
          currentMindMap.value = fromSavedMindMap(saved)
          return
        }
      }

      const tree = await generateMindMapWithGroq(material(), detail)
      const map: CurrentMindMap = { tree, source, sourceText, title, savedId: null, savedAt: null, fromSaved: false }
      currentMindMap.value = map

      if (authStore.user) {
        try {
          const saved = await saveMindMap(source, sourceText, title, tree)
          if (saved) {
            if (currentMindMap.value?.tree === tree) {
              currentMindMap.value = { ...currentMindMap.value, savedId: saved.id, savedAt: saved.updatedAt }
            }
            savedMindMaps.value = [saved, ...savedMindMaps.value.filter(m => m.id !== saved.id)]
          }
        } catch (error) {
          console.warn('⚠️ No se pudo guardar el mapa mental:', error)
        }
      }
    } catch (error) {
      errorMindMap.value = classifyAIError(error, 'No se pudo generar el mapa mental')
      console.error('❌ Error generando el mapa mental:', error)
    } finally {
      loadingMindMap.value = false
    }
  }

  /** Mapa mental de la explicación actual, hecho con su texto, puntos clave y ejemplos */
  async function generateMindMapFromFreeStudy(topic: string, { force = false } = {}): Promise<void> {
    const content = freeStudyContent.value
    if (!content) return
    await buildMindMap('topic', topic, topic, () => ({
      topic,
      material: [
        content.explanation,
        content.keyPoints.length ? `Puntos clave:\n${content.keyPoints.map(p => `- ${p}`).join('\n')}` : '',
        content.examples?.length ? `Ejemplos:\n${content.examples.map(e => `- ${e}`).join('\n')}` : ''
      ].filter(Boolean).join('\n\n')
    }), 'medium', force)
  }

  /** Mapa mental del PDF analizado: resumen, temas y conceptos, no el nombre del archivo */
  async function generateMindMapFromPDF({ force = false } = {}): Promise<void> {
    const analysis = pdfAnalysis.value
    if (!analysis) return
    const topic = analysis.fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim()
    await buildMindMap('pdf', analysis.fileName, analysis.fileName, () => ({
      topic,
      material: [
        `Resumen:\n${analysis.summary}`,
        analysis.mainTopics.length ? `Temas principales:\n${analysis.mainTopics.map(t => `- ${t}`).join('\n')}` : '',
        analysis.keyConcepts.length
          ? `Conceptos clave:\n${analysis.keyConcepts.map(c => `- ${c.term}: ${c.definition}`).join('\n')}`
          : ''
      ].filter(Boolean).join('\n\n')
    }), 'detailed', force)
  }

  function fromSavedMindMap(saved: SavedMindMap): CurrentMindMap {
    return {
      tree: saved.tree,
      source: saved.source,
      sourceText: saved.sourceKey,
      title: saved.title,
      savedId: saved.id,
      savedAt: saved.updatedAt,
      fromSaved: true
    }
  }

  /** Abre un mapa de la lista de guardados, sin llamar a la IA */
  function openSavedMindMap(saved: SavedMindMap) {
    errorMindMap.value = null
    currentMindMap.value = fromSavedMindMap(saved)
  }

  async function loadSavedMindMaps(): Promise<void> {
    if (!authStore.user) return
    try {
      savedMindMaps.value = await listSavedMindMaps()
    } catch (error) {
      logger.debug('No se pudieron cargar los mapas guardados', error)
    }
  }

  async function removeSavedMindMap(id: string): Promise<boolean> {
    try {
      await deleteSavedMindMap(id)
      savedMindMaps.value = savedMindMaps.value.filter(m => m.id !== id)
      if (currentMindMap.value?.savedId === id) {
        currentMindMap.value = { ...currentMindMap.value, savedId: null, savedAt: null, fromSaved: false }
      }
      return true
    } catch (error) {
      console.error('❌ Error borrando el mapa mental:', error)
      return false
    }
  }

  /** Solo se puede regenerar un mapa cuyo material se tiene a mano en esta sesión */
  const canRegenerateMindMap = computed(() => {
    const map = currentMindMap.value
    return !!map && mindMapBuilds.has(buildKey(map.source, map.sourceText))
  })

  /** Pide a la IA un mapa nuevo con el mismo material y reemplaza el guardado */
  async function regenerateMindMap(): Promise<void> {
    const map = currentMindMap.value
    const build = map ? mindMapBuilds.get(buildKey(map.source, map.sourceText)) : undefined
    if (!build) return
    await buildMindMap(build.source, build.sourceText, build.title, build.material, build.detail, true)
  }

  /** Repite la última petición que falló */
  async function retryMindMap(): Promise<void> {
    const build = lastMindMapBuild
    if (!build) return
    await buildMindMap(build.source, build.sourceText, build.title, build.material, build.detail, false)
  }

  /**
   * Limpiar mapa mental actual
   */
  function clearMindMap() {
    currentMindMap.value = null
    errorMindMap.value = null
  }

  return {
    // Estados
    loadingFreeStudy,
    loadingPDF,
    loadingExam,
    loadingResources,
    loadingMindMap,
    errorFreeStudy,
    errorPDF,
    errorExam,
    errorMindMap,

    // Contenidos
    freeStudyContent,
    pdfAnalysis,
    currentExam,
    currentExamResult,
    examHistory,
    educationalResources,
    pomodoroSession,
    currentMindMap,
    savedMindMaps,
    canRegenerateMindMap,

    // Acciones
    studyFreeTopic,
    analyzePDF,
    askQuestionAboutPDF,
    generateExam,
    submitExam,
    loadExamHistory,
    getExamDetails,
    fetchEducationalResources,
    startPomodoro,
    togglePomodoro,
    stopPomodoro,
    resetPomodoro,
    clearFreeStudy,
    clearPDFAnalysis,
    clearCurrentExam,
    generateMindMapFromFreeStudy,
    generateMindMapFromPDF,
    openSavedMindMap,
    regenerateMindMap,
    retryMindMap,
    loadSavedMindMaps,
    removeSavedMindMap,
    clearMindMap
  }
}
