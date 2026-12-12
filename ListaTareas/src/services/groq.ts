/**
 * Servicio para Groq API
 * Modelo principal del Modo Estudio; Gemini actúa como respaldo (ambos vía ai-proxy)
 */

import { callAIProxy, AIProxyError, AIDailyLimitError } from './aiProxy'
import { MindMapFormatError, parseMindMapResponse, type MindMapNode } from '@/utils/mindmap'

const GROQ_MODEL = 'openai/gpt-oss-120b' // Groq retiró Llama 3.x en agosto de 2026

interface GroqMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

interface GroqResponse {
  choices: Array<{
    message: {
      content: string
    }
  }>
}

export class GroqError extends Error {
  statusCode?: number
  isRateLimitError: boolean
  
  constructor(
    message: string,
    statusCode?: number,
    isRateLimitError: boolean = false
  ) {
    super(message)
    this.name = 'GroqError'
    this.statusCode = statusCode
    this.isRateLimitError = isRateLimitError
  }
}

/**
 * Genera contenido usando Groq API
 */
export async function generateWithGroq(
  prompt: string,
  systemPrompt: string,
  temperature: number = 0.7
): Promise<string> {
  const messages: GroqMessage[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: prompt }
  ]

  try {
    // La petición pasa por la Edge Function `ai-proxy`: la clave de Groq vive solo en el servidor
    const data = await callAIProxy<GroqResponse>({
      provider: 'groq',
      model: GROQ_MODEL,
      messages,
      temperature,
      max_tokens: 2000
    }).catch((error: unknown) => {
      if (error instanceof AIDailyLimitError) throw error
      if (error instanceof AIProxyError) {
        // Detectar error de límite de cuota
        if (error.status === 429) {
          throw new GroqError('Límite de cuota de Groq superado', 429, true)
        }
        throw new GroqError(error.message, error.status)
      }
      throw error
    })

    if (!data.choices || !data.choices[0] || !data.choices[0].message) {
      throw new GroqError('Respuesta inválida de Groq')
    }
    
    return data.choices[0].message.content

  } catch (error) {
    if (error instanceof GroqError || error instanceof AIDailyLimitError) {
      throw error
    }
    
    // Error de red u otro
    throw new GroqError(
      error instanceof Error ? error.message : 'Error desconocido con Groq'
    )
  }
}

export type MindMapDetail = 'basic' | 'medium' | 'detailed'

/** Material que la IA debe resumir en el mapa: el texto ya trabajado, no solo el título */
export interface MindMapSource {
  topic: string
  material?: string
}

// El material se recorta para no gastar tokens de más; el resumen y los conceptos caben de sobra
const MAX_MINDMAP_MATERIAL = 12_000

/**
 * Genera un mapa mental con Groq. La IA devuelve un árbol en JSON; el código
 * Mermaid se construye después en el cliente, así el formato siempre es válido.
 */
export async function generateMindMapWithGroq(
  source: MindMapSource,
  detailLevel: MindMapDetail = 'medium'
): Promise<MindMapNode> {
  const systemPrompt = `Eres un experto en crear mapas mentales para estudiar.
Organizas un material en un árbol de ideas: el tema central, sus ramas principales y los detalles de cada rama.

Responde ÚNICAMENTE con un objeto JSON, sin texto antes ni después, con esta forma:
{"label": "Tema central", "children": [{"label": "Rama", "children": [{"label": "Detalle", "children": []}]}]}

REGLAS:
- Cada "label" tiene como mucho 6 palabras y es una idea concreta del material, no una etiqueta genérica como "Introducción" o "Otros".
- Las ramas principales son los bloques de ideas del material; los detalles son definiciones, causas, ejemplos o datos clave.
- Máximo 3 niveles por debajo del tema central.
- Escribe en el mismo idioma que el material.
- Si se da material, usa SOLO lo que dice; no inventes contenido que no aparezca.`

  const detailInstructions: Record<MindMapDetail, string> = {
    basic: 'Haz un mapa sencillo: 3-5 ramas principales con 1-2 detalles cada una.',
    medium: 'Haz un mapa equilibrado: 4-6 ramas principales con 2-3 detalles cada una.',
    detailed: 'Haz un mapa completo: 5-8 ramas principales con 2-4 detalles, y un tercer nivel donde aporte.'
  }

  const material = source.material?.trim().slice(0, MAX_MINDMAP_MATERIAL)
  const prompt = material
    ? `Tema: "${source.topic}"

MATERIAL A RESUMIR EN EL MAPA:
"""
${material}
"""

${detailInstructions[detailLevel]}
Devuelve solo el JSON.`
    : `Tema: "${source.topic}"

${detailInstructions[detailLevel]}
Devuelve solo el JSON.`

  // Si la IA devuelve un JSON roto, se reintenta una vez con menos temperatura
  let lastError: unknown
  for (const temperature of [0.4, 0.1]) {
    const response = await generateWithGroq(prompt, systemPrompt, temperature)
    try {
      return parseMindMapResponse(response)
    } catch (error) {
      if (!(error instanceof MindMapFormatError)) throw error
      lastError = error
    }
  }
  throw new GroqError(
    lastError instanceof Error ? `La IA no devolvió un mapa válido: ${lastError.message}` : 'La IA no devolvió un mapa válido'
  )
}

/**
 * Estudia un tema con Groq
 */
export async function studyTopicWithGroq(topic: string): Promise<{
  explanation: string
  keyPoints: string[]
  examples: string[]
}> {
  const systemPrompt = `Eres un tutor educativo experto. Explicas conceptos de forma clara y estructurada.

Responde en formato JSON con esta estructura EXACTA:
{
  "explanation": "explicación detallada del tema",
  "keyPoints": ["punto clave 1", "punto clave 2", "punto clave 3"],
  "examples": ["ejemplo 1", "ejemplo 2"]
}`

  const prompt = `Explica el tema: "${topic}"

Incluye:
1. Explicación clara y comprensible (2-3 párrafos)
2. 5-7 puntos clave
3. 2-3 ejemplos prácticos

Responde SOLO con el JSON, sin texto adicional.`

  const response = await generateWithGroq(prompt, systemPrompt, 0.7)
  
  // Extraer JSON
  const jsonMatch = response.match(/\{[\s\S]*\}/)
  if (!jsonMatch) {
    throw new GroqError('No se pudo parsear la respuesta')
  }
  
  return JSON.parse(jsonMatch[0])
}

/**
 * Genera un examen usando Groq
 */
export async function generateExamWithGroq(params: {
  topic: string
  content: string
  difficulty?: 'easy' | 'medium' | 'hard'
  questionCount?: number
}): Promise<any> {
  const { topic, content, difficulty = 'medium', questionCount = 10 } = params

  const systemPrompt = `Eres un generador de exámenes educativos experto. Creas preguntas claras, desafiantes y educativas.

Responde ÚNICAMENTE con un objeto JSON válido, sin texto adicional.`

  const prompt = `Genera un examen sobre: ${topic}

CONTENIDO BASE:
${content.substring(0, 2000)}

Genera ${questionCount} preguntas variadas en formato JSON:
{
  "questions": [
    {
      "id": 1,
      "type": "multiple-choice",
      "question": "¿Pregunta clara y específica?",
      "options": ["opción A", "opción B", "opción C", "opción D"],
      "correctAnswer": "opción correcta exacta",
      "explanation": "Explicación educativa de por qué esta es la respuesta correcta",
      "difficulty": "${difficulty}",
      "points": 10
    },
    {
      "id": 2,
      "type": "true-false",
      "question": "Afirmación para evaluar",
      "correctAnswer": "true",
      "explanation": "Explicación detallada",
      "difficulty": "${difficulty}",
      "points": 8
    }
  ],
  "totalPoints": ${questionCount * 10}
}

REQUISITOS:
- DISTRIBUCIÓN: 60% multiple-choice, 30% true-false, 10% short-answer
- DIFICULTAD ${difficulty}: 
  * easy: 5-8 puntos por pregunta
  * medium: 8-12 puntos por pregunta
  * hard: 12-15 puntos por pregunta
- Las preguntas deben cubrir diferentes aspectos del contenido
- Cada pregunta debe tener una explicación educativa
- Para multiple-choice, incluye 4 opciones plausibles
- Para true-false, el correctAnswer debe ser "true" o "false"
- Para short-answer, no incluyas options ni correctAnswer numérico

Responde SOLO con el JSON, sin bloques de código markdown.`

  const response = await generateWithGroq(prompt, systemPrompt, 0.8)
  
  // Limpiar respuesta
  let cleanCode = response.trim()
  cleanCode = cleanCode.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim()
  
  // Extraer JSON
  const jsonMatch = cleanCode.match(/\{[\s\S]*\}/)
  if (!jsonMatch) {
    throw new GroqError('No se pudo parsear el examen generado')
  }
  
  const exam = JSON.parse(jsonMatch[0])
  
  // Validar estructura
  if (!exam.questions || !Array.isArray(exam.questions) || exam.questions.length === 0) {
    throw new GroqError('El examen generado no tiene preguntas válidas')
  }
  
  return exam
}

/**
 * Análisis preliminar de un PDF con Groq (respaldo de analyzePDFWithRAG de Gemini).
 * Devuelve la misma forma: { fileName, summary, mainTopics, keyConcepts, totalSections }.
 */
export async function analyzePDFWithGroq(chunks: string[], fileName: string): Promise<any> {
  // Muestra representativa del inicio del documento, acotada para no gastar tokens de más
  const sampleText = chunks.slice(0, 5).join('\n\n').substring(0, 6000)

  const systemPrompt = `Eres un asistente educativo experto en análisis de documentos.
Responde SOLO con un objeto JSON válido, sin texto adicional, con esta estructura EXACTA:
{
  "fileName": "nombre del archivo",
  "summary": "resumen general del documento (2-3 párrafos)",
  "mainTopics": ["tema 1", "tema 2", "tema 3"],
  "keyConcepts": [{ "term": "concepto", "definition": "definición clara y concisa" }],
  "totalSections": 0
}`

  const prompt = `ARCHIVO: ${fileName}
TOTAL DE SECCIONES: ${chunks.length}

MUESTRA DEL CONTENIDO:
${sampleText}

Identifica 3-6 temas principales y 5-8 conceptos clave con su definición.`

  const response = await generateWithGroq(prompt, systemPrompt, 0.4)
  const jsonMatch = response.match(/\{[\s\S]*\}/)
  if (!jsonMatch) {
    throw new GroqError('No se pudo analizar el PDF')
  }

  const analysis = JSON.parse(jsonMatch[0])
  return { ...analysis, fileName, totalSections: chunks.length }
}

/**
 * Responde una pregunta sobre un PDF a partir de los fragmentos relevantes
 * (respaldo de answerQuestionWithRAG de Gemini).
 */
export async function answerQuestionWithGroq(
  question: string,
  relevantChunks: Array<{ content: string; similarity: number }>
): Promise<string> {
  const context = relevantChunks
    .map((chunk, i) => `[Sección ${i + 1}] ${chunk.content}`)
    .join('\n\n')

  const systemPrompt = `Eres un tutor educativo. Responde basándote ÚNICAMENTE en el contexto proporcionado.
Si el contexto no tiene información suficiente, dilo claramente. Usa un tono pedagógico y amigable.`

  const prompt = `PREGUNTA: ${question}

CONTEXTO RELEVANTE:
${context}`

  return generateWithGroq(prompt, systemPrompt, 0.5)
}
