package app.apunta.data

import app.apunta.logic.Explanation
import app.apunta.logic.MindMapNode
import app.apunta.logic.PdfAnalysis
import app.apunta.logic.Question
import app.apunta.logic.local
import app.apunta.logic.mindMapFrom
import app.apunta.logic.usableQuestions
import io.github.jan.supabase.exceptions.RestException
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import java.time.Duration
import java.time.Instant
import java.time.LocalDate

/** Las claves de la IA viven en el servidor: todo pasa por la función `ai-proxy`, con la sesión del usuario. */
private enum class Provider { Groq, Gemini }

// Lo mismo que pide la web; la función solo acepta estos
private const val GROQ_MODEL = "openai/gpt-oss-120b"
private const val GEMINI_MODEL = "gemini-2.5-flash"

/** La función prueba varios proveedores antes de rendirse, hasta 140 s. */
private const val PROXY_TIMEOUT = 150_000L

/** La IA a veces manda números entre comillas o deja una coma de más. */
private val AiJson = Json(AppJson) { isLenient = true; allowTrailingComma = true }

class BadAnswer(message: String) : Exception(message)

private suspend fun Provider.ask(prompt: String, system: String, temperature: Double): String {
    val body = when (this) {
        Provider.Groq -> buildJsonObject {
            put("provider", "groq")
            put("model", GROQ_MODEL)
            putJsonArray("messages") {
                addJsonObject { put("role", "system"); put("content", system) }
                addJsonObject { put("role", "user"); put("content", prompt) }
            }
            put("temperature", temperature)
            put("max_tokens", 2000)
        }
        Provider.Gemini -> buildJsonObject {
            put("provider", "gemini")
            put("operation", "generateContent")
            put("model", GEMINI_MODEL)
            put("prompt", "$system\n\n$prompt")
        }
    }
    val answer = callFunction("ai-proxy", body, PROXY_TIMEOUT)
    return runCatching {
        when (this) {
            Provider.Groq -> answer.getValue("choices").jsonArray.first().jsonObject.getValue("message").jsonObject.getValue("content").jsonPrimitive.content
            Provider.Gemini -> answer.getValue("candidates").jsonArray.first().jsonObject.getValue("content").jsonObject.getValue("parts").jsonArray
                .joinToString("") { it.jsonObject["text"]?.jsonPrimitive?.contentOrNull.orEmpty() }
        }
    }.getOrElse { throw BadAnswer("Respuesta vacía de la IA") }
}

/** El JSON de la respuesta aunque venga entre ```json o con texto alrededor. */
fun jsonIn(text: String): JsonObject {
    val start = text.indexOf('{')
    val end = text.lastIndexOf('}')
    if (start < 0 || end <= start) throw BadAnswer("La respuesta no trae JSON")
    return AiJson.parseToJsonElement(text.substring(start, end + 1)).jsonObject
}

/**
 * Pregunta y lee la respuesta. Si la caída es del proveedor, la función ya probó los demás; aquí solo se repite, con el
 * otro, cuando la respuesta llega mal formada.
 */
private suspend fun <T> ask(system: String, prompt: String, first: Provider = Provider.Gemini, temperature: Double = 0.7, read: (JsonObject) -> T): T {
    suspend fun attempt(provider: Provider) = read(jsonIn(provider.ask(prompt, "$system\nResponde SOLO con un objeto JSON válido, sin texto adicional.", temperature)))
    return try {
        attempt(first)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        // Los fallos de lectura de JSON son IllegalArgumentException
        if (e !is BadAnswer && e !is IllegalArgumentException) throw e
        attempt(if (first == Provider.Groq) Provider.Gemini else Provider.Groq)
    }
}

private inline fun <reified T> JsonObject.read(): T = AiJson.decodeFromJsonElement(this)

// ---------- Errores ----------

enum class AiErrorKind { Limit, Busy, Auth, Offline, Other }

data class AiError(val kind: AiErrorKind, val title: String, val text: String) {
    val retryable get() = kind != AiErrorKind.Limit && kind != AiErrorKind.Auth
}

fun aiError(error: Throwable, fallback: String): AiError {
    logError(fallback, error)
    val status = (error as? RestException)?.statusCode
    val code = runCatching { jsonIn(error.reason)["code"]?.jsonPrimitive?.contentOrNull }.getOrNull()
    return when {
        code == "daily_limit" -> AiError(AiErrorKind.Limit, "Llegaste al límite diario de IA", "Se reinicia mañana. Mientras tanto puedes seguir usando el resto de Apunta.")
        !Connectivity.online -> AiError(AiErrorKind.Offline, "Sin conexión", "Las funciones de IA necesitan internet. Vuelve a intentarlo cuando tengas conexión.")
        status == 429 -> AiError(AiErrorKind.Busy, "La IA está saturada", "Hay demasiadas peticiones ahora mismo. Espera un minuto y vuelve a intentarlo.")
        status == 401 || status == 403 -> AiError(AiErrorKind.Auth, "Tu sesión caducó", "Vuelve a iniciar sesión para seguir usando la IA.")
        status != null && status >= 500 || isNetworkError(error) -> AiError(AiErrorKind.Busy, "La IA no responde", "El servicio de IA falló por su lado. Inténtalo de nuevo en un momento.")
        else -> AiError(AiErrorKind.Other, fallback, "Inténtalo de nuevo en un momento.")
    }
}

// ---------- Estudio ----------

suspend fun explainTopic(topic: String): Explanation = ask(
    """Eres un tutor educativo experto. Explicas conceptos de forma clara y estructurada. Usa esta estructura EXACTA:
{"explanation": "explicación detallada del tema", "keyPoints": ["punto clave 1", "punto clave 2"], "examples": ["ejemplo 1", "ejemplo 2"]}""",
    """Explica el tema: "$topic"

Incluye:
1. Explicación clara y comprensible (2-3 párrafos)
2. 5-7 puntos clave
3. 2-3 ejemplos prácticos""",
    Provider.Groq,
) { answer -> answer.read<Explanation>().also { if (it.explanation.isBlank()) throw BadAnswer("Explicación vacía") } }

suspend fun analyzePdf(chunks: List<String>, fileName: String): PdfAnalysis = ask(
    """Eres un asistente educativo experto en análisis de documentos. Usa esta estructura EXACTA:
{"summary": "resumen general del documento (2-3 párrafos)", "mainTopics": ["tema 1", "tema 2"], "keyConcepts": [{"term": "concepto", "definition": "definición clara y concisa"}]}""",
    """ARCHIVO: $fileName
TOTAL DE SECCIONES: ${chunks.size}

MUESTRA DEL CONTENIDO:
${chunks.take(5).joinToString("\n\n")}

Identifica 3-6 temas principales y 5-8 conceptos clave con su definición. Escribe en el idioma del documento.""",
    temperature = 0.4,
) { answer -> answer.read<PdfAnalysis>().also { if (it.summary.isBlank()) throw BadAnswer("Resumen vacío") }.copy(fileName = fileName, totalSections = chunks.size).clean() }

suspend fun makeMindMap(topic: String, material: String, detailed: Boolean): MindMapNode = ask(
    """Eres un experto en crear mapas mentales para estudiar.
Organizas un material en un árbol de ideas: el tema central, sus ramas principales y los detalles de cada rama. Usa esta forma:
{"label": "Tema central", "children": [{"label": "Rama", "children": [{"label": "Detalle", "children": []}]}]}

REGLAS:
- Cada "label" tiene como mucho 6 palabras y es una idea concreta del material, no una etiqueta genérica como "Introducción" o "Otros".
- Las ramas principales son los bloques de ideas del material; los detalles son definiciones, causas, ejemplos o datos clave.
- Máximo 3 niveles por debajo del tema central.
- Escribe en el mismo idioma que el material.
- Usa SOLO lo que dice el material; no inventes contenido que no aparezca.""",
    """Tema: "$topic"

MATERIAL A RESUMIR EN EL MAPA:
${material.take(12_000)}

""" + if (detailed) "Haz un mapa completo: 5-8 ramas principales con 2-4 detalles, y un tercer nivel donde aporte."
    else "Haz un mapa equilibrado: 4-6 ramas principales con 2-3 detalles cada una.",
    Provider.Groq, 0.4,
) { mindMapFrom(it) ?: throw BadAnswer("El mapa no tiene ramas") }

@Serializable
private class Questions(val questions: List<Question> = emptyList())

suspend fun makeExam(topic: String, content: String): List<Question> = ask(
    "Eres un generador de exámenes educativos experto. Creas preguntas claras, desafiantes y educativas.",
    """Genera un examen sobre: $topic

CONTENIDO BASE:
${content.take(4000)}

Genera 10 preguntas variadas con este formato:
{"questions": [
  {"id": 1, "type": "multiple-choice", "question": "¿Pregunta clara y específica?", "options": ["opción A", "opción B", "opción C", "opción D"], "correctAnswer": "opción correcta exacta", "explanation": "por qué es la correcta", "difficulty": "medium", "points": 10},
  {"id": 2, "type": "true-false", "question": "Afirmación para evaluar", "correctAnswer": "true", "explanation": "explicación", "difficulty": "medium", "points": 8},
  {"id": 3, "type": "short-answer", "question": "¿Qué término…?", "correctAnswer": "una o dos palabras", "explanation": "explicación", "difficulty": "medium", "points": 10}
]}

REQUISITOS:
- Distribución: 60% multiple-choice, 30% true-false, 10% short-answer
- Dificultad media: de 8 a 12 puntos por pregunta
- Las preguntas cubren aspectos distintos del contenido
- multiple-choice lleva 4 opciones plausibles y correctAnswer repite una de ellas letra por letra
- En true-false, correctAnswer es "true" o "false"
- short-answer se contesta con una o dos palabras, sin varias respuestas posibles
- Explicaciones de una o dos frases""",
    Provider.Groq, 0.8,
) { answer -> usableQuestions(answer.read<Questions>().questions).ifEmpty { throw BadAnswer("El examen no tiene preguntas") } }

// ---------- Tareas ----------

@Serializable
data class Expanded(val title: String = "", val description: String = "", val suggestedTags: List<String> = emptyList())

suspend fun expandTask(title: String): Expanded = ask(
    "Ayudas a un estudiante a concretar sus tareas.",
    """La tarea "$title" es muy general. Expándela con detalles concretos y accionables.

Responde en formato JSON:
{"title": "título mejorado y específico", "description": "descripción detallada con pasos claros", "suggestedTags": ["tag1", "tag2", "tag3"]}

Haz que la tarea sea específica, medible y alcanzable.""",
) { answer -> answer.read<Expanded>().also { if (it.title.isBlank()) throw BadAnswer("Sin título") } }

@Serializable
data class SuggestedPriority(val suggested: Priority, val reasoning: String = "", val confidence: Double = 0.0)

suspend fun suggestPriority(title: String, due: Instant?, description: String): SuggestedPriority = ask(
    "Ayudas a un estudiante a ordenar sus tareas. Hoy es ${Instant.now().local().toLocalDate()}.",
    """Analiza la siguiente tarea y sugiere una prioridad apropiada:

Tarea: "$title"
${if (due != null) "Fecha límite: ${due.local().toLocalDateTime()}" else "Sin fecha límite"}
${if (description.isNotBlank()) "Descripción: $description" else ""}

Responde en formato JSON:
{"suggested": "urgent" | "high" | "medium" | "low", "reasoning": "explicación breve de por qué esta prioridad", "confidence": número entre 0 y 1}

Considera:
- urgent: Fecha límite hoy o mañana, o muy crítico
- high: Importante y próximo
- medium: Importante pero no urgente
- low: Puede esperar""",
) { it.read() }

@Serializable
private class Tags(val tags: List<String> = emptyList())

suspend fun suggestTags(title: String, description: String, existing: List<String>): List<String> = ask(
    "Ayudas a un estudiante a etiquetar sus tareas.",
    """Para la tarea "$title"${if (description.isNotBlank()) " ($description)" else ""}, sugiere etiquetas relevantes.

Etiquetas existentes en el sistema: ${existing.joinToString(", ")}

Responde en formato JSON: {"tags": ["tag1", "tag2", "tag3"]}

Prioriza usar etiquetas existentes cuando sean apropiadas. Sugiere 2-4 etiquetas.""",
) { answer -> answer.read<Tags>().tags.map { it.trim().removePrefix("#") }.filter { it.isNotEmpty() } }

@Serializable
data class SubtaskIdea(val title: String = "", val description: String = "", val estimatedTime: String = "")

@Serializable
private class SubtaskIdeas(val subtasks: List<SubtaskIdea> = emptyList())

suspend fun splitTask(title: String, description: String): List<SubtaskIdea> = ask(
    "Ayudas a un estudiante a dividir tareas grandes en pasos.",
    """Para la tarea "$title"${if (description.isNotBlank()) " con descripción: $description" else ""}, genera subtareas específicas y accionables.

Responde en formato JSON:
{"subtasks": [{"title": "título corto de la subtarea", "description": "descripción detallada", "estimatedTime": "tiempo estimado (ej: 30 min, 2 horas)"}]}

Genera entre 3-6 subtareas lógicas y ordenadas.""",
) { answer -> answer.read<SubtaskIdeas>().subtasks.filter { it.title.isNotBlank() }.ifEmpty { throw BadAnswer("Sin subtareas") } }

@Serializable
data class DayAdvice(val highlights: List<String> = emptyList(), val recommendations: List<String> = emptyList(), val motivationalMessage: String = "")

/** Los números del día se cuentan en el teléfono; la IA solo pone las palabras. */
data class DayNumbers(val date: LocalDate, val done: List<Todo>, val pending: List<Todo>, val overdue: List<Todo>)

fun dayNumbers(todos: List<Todo>, now: Instant = Instant.now()): DayNumbers {
    val today = now.local().toLocalDate()
    return DayNumbers(
        today,
        todos.filter { it.isDone && it.completedAt?.let(::parseInstant)?.local()?.toLocalDate() == today },
        todos.filter { t -> t.isOpen && t.due?.let { it >= now && it.local().toLocalDate() == today } == true },
        todos.filter { t -> t.isOpen && t.due?.let { it < now } == true },
    )
}

/** Lo que la IA necesita de una tarea, sin ids. Con cientos atrasadas no aporta mandarlas todas. */
private fun brief(todos: List<Todo>) = buildJsonArray {
    for (todo in todos.take(50)) addJsonObject {
        put("title", todo.title)
        put("priority", AppJson.encodeToJsonElement(Priority.serializer(), todo.priority))
        put("completed", todo.isDone)
        put("due_date", todo.dueDate)
        put("created_at", todo.createdAt)
        put("completed_at", todo.completedAt)
    }
}

suspend fun adviseDay(day: DayNumbers): DayAdvice = ask(
    "Ayudas a un estudiante a organizar el día. Eres positivo, específico y accionable.",
    """Genera un resumen motivacional para el día ${day.date}:

- Tareas completadas hoy: ${day.done.size}
- Tareas pendientes para hoy: ${day.pending.size}
- Tareas atrasadas: ${day.overdue.size}

Tareas:
${brief(day.done + day.pending + day.overdue)}

Responde en formato JSON:
{"highlights": ["logro1", "logro2"], "recommendations": ["recomendación1", "recomendación2"], "motivationalMessage": "mensaje positivo y motivador"}""",
) { it.read() }

@Serializable
data class Overload(val date: String = "", val reason: String = "", val suggestion: String = "")

@Serializable
private class Overloads(val conflicts: List<Overload> = emptyList())

suspend fun checkOverload(days: Map<LocalDate, List<Todo>>): List<Pair<LocalDate, Overload>> = ask(
    "Ayudas a un estudiante a repartir sus entregas.",
    """Analiza estos días con varias tareas y detecta posibles conflictos de tiempo:

${buildJsonArray { days.forEach { (date, todos) -> addJsonObject { put("date", "$date"); put("tasks", brief(todos)) } } }}

Responde en formato JSON, con las fechas tal como vienen:
{"conflicts": [{"date": "AAAA-MM-DD", "reason": "por qué hay conflicto", "suggestion": "cómo resolverlo"}]}

Considera la prioridad y cantidad de tareas para detectar sobrecarga.""",
) { answer ->
    // Las tareas de cada día se pintan desde el teléfono: la IA podría inventarlas
    answer.read<Overloads>().conflicts.mapNotNull { found -> days.keys.find { "$it" == found.date.take(10) }?.let { it to found } }
}

data class Progress(val rate: Int, val averageDays: Double?, val byPriority: Map<Priority, Int>)

fun progressOf(todos: List<Todo>): Progress {
    val done = todos.filter { it.isDone }
    val days = done.mapNotNull { t -> t.completedAt?.let { Duration.between(parseInstant(t.createdAt), parseInstant(it)).toMinutes() / 1440.0 } }
    return Progress(
        if (todos.isEmpty()) 0 else done.size * 100 / todos.size,
        days.ifEmpty { null }?.average()?.coerceAtLeast(0.0),
        Priority.entries.reversed().associateWith { p -> todos.count { it.priority == p } },
    )
}

@Serializable
data class Insight(val mostProductiveTime: String = "", val suggestions: List<String> = emptyList())

suspend fun analyzeProductivity(todos: List<Todo>, progress: Progress): Insight = ask(
    "Analizas la productividad de un estudiante a partir de sus tareas.",
    """Analiza la siguiente información y da consejos:

- Total de tareas: ${todos.size}
- Completadas: ${progress.rate} %
- Por prioridad: ${progress.byPriority.entries.joinToString { "${it.key.label}: ${it.value}" }}

Las más recientes:
${brief(todos.sortedByDescending { it.updatedAt })}

Responde en formato JSON:
{"mostProductiveTime": "descripción del mejor momento", "suggestions": ["sugerencia1", "sugerencia2", "sugerencia3"]}""",
) { it.read() }
