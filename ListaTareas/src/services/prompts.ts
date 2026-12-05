/**
 * Prompts que usa `gemini.ts`. Aquí solo se construye el texto: las llamadas,
 * el parseo y el manejo de errores viven en el servicio.
 */

// ============================================
// Tareas
// ============================================

export function productivityPrompt(taskData: any): string {
  return `Analiza la siguiente información de productividad y proporciona insights:

Datos de tareas:
- Total de tareas: ${taskData.total}
- Completadas: ${taskData.completed}
- Pendientes: ${taskData.pending}
- Por prioridad: ${JSON.stringify(taskData.byPriority)}

Tareas detalladas:
${JSON.stringify(taskData.tasks, null, 2)}

Por favor proporciona un análisis en formato JSON con:
{
  "completionRate": número (0-100),
  "averageTimeToComplete": número (días promedio),
  "mostProductiveTime": "descripción del mejor momento",
  "tasksByPriority": { "urgent": n, "high": n, "medium": n, "low": n },
  "suggestions": ["sugerencia1", "sugerencia2", "sugerencia3"],
  "trends": {
    "weeklyCompletion": [n1, n2, n3, n4, n5, n6, n7],
    "priorityDistribution": [urgent%, high%, medium%, low%]
  }
}`
}

export function subtasksPrompt(taskTitle: string, taskDescription?: string): string {
  return `Para la tarea "${taskTitle}"${taskDescription ? ` con descripción: ${taskDescription}` : ''}, genera subtareas específicas y accionables.

Responde en formato JSON:
{
  "subtasks": [
    {
      "title": "título corto de la subtarea",
      "description": "descripción detallada",
      "estimatedTime": "tiempo estimado (ej: 30 min, 2 horas)",
      "order": 1
    }
  ]
}

Genera entre 3-6 subtareas lógicas y ordenadas.`
}

export function priorityPrompt(taskTitle: string, dueDate?: string, description?: string): string {
  return `Analiza la siguiente tarea y sugiere una prioridad apropiada:

Tarea: "${taskTitle}"
${dueDate ? `Fecha límite: ${dueDate}` : 'Sin fecha límite'}
${description ? `Descripción: ${description}` : ''}

Responde en formato JSON:
{
  "suggested": "urgent" | "high" | "medium" | "low",
  "reasoning": "explicación breve de por qué esta prioridad",
  "confidence": número entre 0 y 1
}

Considera:
- urgent: Fecha límite hoy o mañana, o muy crítico
- high: Importante y próximo
- medium: Importante pero no urgente
- low: Puede esperar`
}

export function expandTaskPrompt(vagueTask: string): string {
  return `La tarea "${vagueTask}" es muy general. Expándela con detalles concretos y accionables.

Responde en formato JSON:
{
  "title": "título mejorado y específico",
  "description": "descripción detallada con pasos claros",
  "suggestedTags": ["tag1", "tag2", "tag3"],
  "estimatedDuration": "tiempo estimado (ej: 2 horas, 1 día)",
  "detailedSteps": ["paso 1", "paso 2", "paso 3"]
}

Haz que la tarea sea SMART (Específica, Medible, Alcanzable, Relevante, con Tiempo definido).`
}

export function dailySummaryPrompt(summaryData: any): string {
  return `Genera un resumen motivacional para el día ${summaryData.date}:

Estadísticas:
- Tareas completadas: ${summaryData.completed}
- Tareas pendientes: ${summaryData.pending}
- Tareas atrasadas: ${summaryData.overdue}

Tareas del día:
${JSON.stringify(summaryData.tasks, null, 2)}

Responde en formato JSON:
{
  "date": "${summaryData.date}",
  "completedCount": ${summaryData.completed},
  "pendingCount": ${summaryData.pending},
  "overdueCount": ${summaryData.overdue},
  "highlights": ["logro1", "logro2"],
  "recommendations": ["recomendación1", "recomendación2"],
  "motivationalMessage": "mensaje positivo y motivador"
}

Sé positivo, específico y accionable.`
}

export function timeConflictsPrompt(potentialConflicts: unknown[]): string {
  return `Analiza estos días con múltiples tareas y detecta posibles conflictos de tiempo:

${JSON.stringify(potentialConflicts, null, 2)}

Responde en formato JSON:
{
  "conflicts": [
    {
      "date": "fecha",
      "tasks": [{ "id": "id", "title": "título", "priority": "prioridad" }],
      "reason": "por qué hay conflicto",
      "suggestion": "cómo resolverlo"
    }
  ]
}

Considera la prioridad y cantidad de tareas para detectar sobrecarga.`
}

export function tagsPrompt(taskTitle: string, taskDescription: string | undefined, existingTags: string[]): string {
  return `Para la tarea "${taskTitle}"${taskDescription ? ` (${taskDescription})` : ''}, sugiere etiquetas relevantes.

Etiquetas existentes en el sistema: ${existingTags.join(', ')}

Responde en formato JSON:
{
  "tags": ["tag1", "tag2", "tag3"]
}

Prioriza usar etiquetas existentes cuando sean apropiadas. Sugiere 2-4 etiquetas.`
}

// ============================================
// Modo estudio
// ============================================

export function studyTopicPrompt(topic: string): string {
  return `Eres un tutor educativo experto. Explica el siguiente tema de manera clara y pedagógica:

TEMA: "${topic}"

Proporciona tu respuesta en formato JSON:
{
  "explanation": "explicación detallada y didáctica del tema con ejemplos",
  "keyPoints": ["punto clave 1", "punto clave 2", "punto clave 3"],
  "examples": ["ejemplo práctico 1", "ejemplo práctico 2"]
}

INSTRUCCIONES:
- La explicación debe ser comprensible para un estudiante
- Usa analogías y ejemplos del mundo real
- Estructura la información de manera lógica
- Incluye 3-5 puntos clave
- Proporciona 2-3 ejemplos prácticos
- Si es un tema complejo, divídelo en partes más simples`
}

export function examPrompt(params: {
  topic: string
  content: string
  difficulty: 'easy' | 'medium' | 'hard'
  questionCount: number
}): string {
  const { topic, content, difficulty, questionCount } = params
  return `Genera un examen educativo basado en el siguiente contenido:

TEMA: ${topic}
DIFICULTAD: ${difficulty}
NÚMERO DE PREGUNTAS: ${questionCount}

CONTENIDO A EVALUAR:
${content.substring(0, 8000)}

Genera el examen en formato JSON:
{
  "questions": [
    {
      "id": 1,
      "type": "multiple-choice" | "true-false" | "short-answer",
      "question": "pregunta clara y específica",
      "options": ["opción A", "opción B", "opción C", "opción D"],
      "correctAnswer": "respuesta correcta",
      "explanation": "explicación de por qué esta es la respuesta correcta",
      "difficulty": "easy" | "medium" | "hard",
      "points": 10
    }
  ]
}

INSTRUCCIONES PARA GENERAR PREGUNTAS:
1. Distribuye los tipos de preguntas:
   - 60% multiple-choice (4 opciones cada una)
   - 30% true-false
   - 10% short-answer

2. Distribución de dificultad (si es ${difficulty}):
   - easy: preguntas directas sobre conceptos básicos
   - medium: aplicación de conceptos y relaciones
   - hard: análisis, síntesis y pensamiento crítico

3. Puntos por dificultad:
   - easy: 5-8 puntos
   - medium: 8-12 puntos
   - hard: 12-15 puntos

4. IMPORTANTE:
   - Las preguntas deben cubrir diferentes aspectos del contenido
   - Las opciones incorrectas deben ser plausibles pero claramente incorrectas
   - Cada pregunta debe tener una explicación educativa
   - Evita preguntas ambiguas o con múltiples interpretaciones
   - Para true-false, la afirmación debe ser clara y definitiva

5. Asegúrate de generar exactamente ${questionCount} preguntas`
}

export function pdfAnalysisPrompt(fileName: string, totalSections: number, sampleText: string): string {
  return `Analiza este documento educativo basándote en la siguiente muestra:

ARCHIVO: ${fileName}
TOTAL DE SECCIONES: ${totalSections}

MUESTRA DEL CONTENIDO:
${sampleText}

Proporciona un análisis preliminar en formato JSON:
{
  "fileName": "${fileName}",
  "summary": "resumen general del documento (2-3 párrafos)",
  "mainTopics": ["tema principal 1", "tema principal 2", "tema principal 3"],
  "keyConcepts": [
    {
      "term": "concepto clave",
      "definition": "definición clara y concisa"
    }
  ],
  "totalSections": ${totalSections}
}

INSTRUCCIONES:
- El resumen debe capturar la esencia del documento
- Identifica 3-6 temas principales
- Extrae 5-8 conceptos clave con sus definiciones
- Este es un análisis preliminar; el usuario podrá hacer preguntas específicas después`
}

export function pdfQuestionPrompt(question: string, context: string): string {
  return `Eres un tutor educativo. Responde la siguiente pregunta basándote ÚNICAMENTE en el contexto proporcionado:

PREGUNTA: ${question}

CONTEXTO RELEVANTE:
${context}

INSTRUCCIONES:
- Responde de manera clara y educativa
- Usa solo la información del contexto proporcionado
- Si el contexto no tiene información suficiente, indícalo claramente
- Estructura tu respuesta con ejemplos si es posible
- Mantén un tono pedagógico y amigable`
}

export function resourcesPrompt(topic: string): string {
  return `Genera una lista de recursos educativos recomendados para estudiar el tema: "${topic}"

Proporciona la respuesta en formato JSON:
{
  "videos": [
    {
      "title": "Título del video educativo",
      "description": "Breve descripción de qué trata",
      "url": "https://www.youtube.com/watch?v=ejemplo"
    }
  ],
  "documents": [
    {
      "title": "Título del documento académico",
      "description": "Descripción del contenido",
      "type": "PDF | Article | Book"
    }
  ],
  "websites": [
    {
      "title": "Nombre del sitio web educativo",
      "description": "Qué tipo de información ofrece",
      "url": "https://ejemplo.com"
    }
  ]
}

IMPORTANTE:
- Sugiere recursos REALES y de calidad reconocida
- Para videos, sugiere canales educativos conocidos (Khan Academy, CrashCourse, etc.)
- Para documentos, sugiere artículos científicos, libros de texto reconocidos
- Para websites, sugiere sitios educativos de prestigio (.edu, enciclopedias, etc.)
- Incluye al menos 3 recursos de cada tipo
- Las URLs deben ser reales y verificables`
}
