package app.apunta.logic

import app.apunta.data.Todo
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToInt

// ---------- Textos de la IA ----------

@Serializable
data class Explanation(val explanation: String = "", val keyPoints: List<String> = emptyList(), val examples: List<String> = emptyList()) {
    /** Lo que se le da a la IA para hacer el mapa mental. */
    fun material() = listOfNotNull(
        explanation,
        keyPoints.ifEmpty { null }?.joinToString("\n", "Puntos clave:\n") { "- $it" },
        examples.ifEmpty { null }?.joinToString("\n", "Ejemplos:\n") { "- $it" },
    ).joinToString("\n\n")
}

@Serializable
data class Concept(val term: String = "", val definition: String = "")

@Serializable
data class PdfAnalysis(
    val fileName: String = "",
    val summary: String = "",
    val mainTopics: List<String> = emptyList(),
    val keyConcepts: List<Concept> = emptyList(),
    val totalSections: Int = 0,
) {
    val title get() = fileName.replace(Regex("\\.pdf$", RegexOption.IGNORE_CASE), "")

    fun material() = listOfNotNull(
        "Resumen:\n$summary",
        mainTopics.ifEmpty { null }?.joinToString("\n", "Temas principales:\n") { "- $it" },
        keyConcepts.ifEmpty { null }?.joinToString("\n", "Conceptos clave:\n") { "- ${it.term}: ${it.definition}" },
    ).joinToString("\n\n")

    fun clean() = copy(
        mainTopics = mainTopics.map(::plain),
        keyConcepts = keyConcepts.map { Concept(plain(it.term), plain(it.definition)) },
    )

    private fun plain(text: String) = text.replace("**", "").trim()
}

/** Trozos que se solapan, cortados en final de frase o de línea; los muy cortos sobran. Como `splitTextIntoChunks` en la web. */
fun splitIntoChunks(text: String, size: Int = 1000, overlap: Int = 200): List<String> = buildList {
    var start = 0
    while (start < text.length) {
        val end = minOf(start + size, text.length)
        if (end == text.length) {
            add(text.substring(start).trim())
            break
        }
        val window = text.substring(start, end)
        val cut = maxOf(window.lastIndexOf(". "), window.lastIndexOf('\n'))
        val next = if (cut > size / 2) start + cut + 1 else end
        add(text.substring(start, next).trim())
        start = maxOf(next - overlap, start + 1)
    }
}.filter { it.length > 50 }

/** La «Explicación detallada» del PDF: lo que dijo la IA con frases del propio documento. Es también la base del examen. */
fun detailedExplanation(analysis: PdfAnalysis, chunks: List<String>): String {
    fun sentences(chunk: String) = Regex("[^.!?]+[.!?]+").findAll(chunk).map { it.value.trim() }.toList()
    return buildList {
        add("**Resumen del contenido del documento**")
        add(analysis.summary)
        chunks.firstOrNull()?.let { add(sentences(it).take(3).joinToString(" ")) }
        if (analysis.mainTopics.isNotEmpty()) add("## Temas principales")
        analysis.mainTopics.forEachIndexed { index, topic ->
            add("**Tema principal ${index + 1}**: $topic")
            for (chunk in chunks.filter { it.contains(topic, ignoreCase = true) }.take(2)) {
                val found = sentences(chunk)
                add(found.find { it.contains(topic, ignoreCase = true) } ?: found.firstOrNull().orEmpty())
            }
        }
        if (analysis.keyConcepts.isNotEmpty()) add("## Conceptos clave")
        analysis.keyConcepts.forEach { add("**${it.term}**: ${it.definition}") }
    }.filter { it.isNotBlank() }.joinToString("\n\n")
}

sealed interface Block {
    val text: String

    data class Heading(override val text: String) : Block
    data class Bullet(override val text: String) : Block
    data class Paragraph(override val text: String) : Block
}

/** Markdown básico: encabezados, listas y párrafos. La negrita y la cursiva se aplican al pintar cada texto. */
fun markdownBlocks(markdown: String): List<Block> = buildList {
    val paragraph = mutableListOf<String>()
    fun close() {
        if (paragraph.isNotEmpty()) add(Block.Paragraph(paragraph.joinToString("\n")))
        paragraph.clear()
    }
    for (line in markdown.lines().map { it.trim() }) {
        val heading = Regex("^#{1,6}\\s+(.+)$").find(line)
        val bullet = Regex("^(?:[-•*]|\\d+[.)])\\s+(.+)$").find(line)
        when {
            heading != null -> { close(); add(Block.Heading(heading.groupValues[1])) }
            bullet != null -> { close(); add(Block.Bullet(bullet.groupValues[1])) }
            line.isEmpty() -> close()
            else -> paragraph += line
        }
    }
    close()
}

// ---------- Exámenes ----------

@Serializable
enum class QuestionType {
    @SerialName("multiple-choice") Choice,
    @SerialName("true-false") TrueFalse,
    @SerialName("short-answer") Short,
    @SerialName("essay") Essay,
}

@Serializable
data class Question(
    val id: Int = 0,
    val type: QuestionType = QuestionType.Short,
    val question: String = "",
    val options: List<String> = emptyList(),
    /** Un texto, varios o un booleano, según le dé a la IA. */
    val correctAnswer: JsonElement = JsonPrimitive(""),
    val explanation: String = "",
    val difficulty: String = "medium",
    val points: Int = 10,
)

@Serializable
data class AnswerDetail(
    val questionId: Int,
    val userAnswer: JsonElement,
    val correctAnswer: JsonElement,
    val isCorrect: Boolean,
    val points: Int,
)

data class Exam(val id: String, val topic: String, val questions: List<Question>) {
    val totalPoints get() = questions.sumOf { it.points }

    /** Dos minutos por pregunta. */
    val seconds get() = questions.size * 120
}

data class ExamResult(val score: Int, val percentage: Int, val details: List<AnswerDetail>) {
    val correct get() = details.count { it.isCorrect }
}

fun answerText(answer: JsonElement): String = when (answer) {
    is JsonArray -> answer.joinToString(", ") { answerText(it) }
    is JsonPrimitive -> when (answer.content) {
        "true" -> "Verdadero"
        "false" -> "Falso"
        "null" -> ""
        else -> answer.content
    }
    else -> answer.toString()
}

/** Quita de la respuesta de la IA lo que no se puede contestar y numera: dos preguntas con el mismo id compartirían respuesta. */
fun usableQuestions(questions: List<Question>): List<Question> = questions
    .filter { it.question.isNotBlank() && answerText(it.correctAnswer).isNotBlank() && (it.type != QuestionType.Choice || it.options.size > 1) }
    .mapIndexed { index, question -> question.copy(id = index + 1, points = question.points.coerceAtLeast(1)) }

fun grade(exam: Exam, answers: Map<Int, String>): ExamResult {
    fun normal(text: String) = text.trim().lowercase().removeSuffix(".")
    val details = exam.questions.map { question ->
        val answer = answers[question.id].orEmpty()
        val right = normal(answer).isNotEmpty() && normal(answerText(JsonPrimitive(answer))) == normal(answerText(question.correctAnswer))
        AnswerDetail(question.id, JsonPrimitive(answer), question.correctAnswer, right, if (right) question.points else 0)
    }
    val score = details.sumOf { it.points }
    return ExamResult(score, (score * 100.0 / exam.totalPoints.coerceAtLeast(1)).roundToInt(), details)
}

fun scoreLabel(percentage: Int) = when {
    percentage >= 90 -> "Excelente"
    percentage >= 70 -> "Bien hecho"
    percentage >= 50 -> "Casi: repasa los fallos"
    else -> "Toca repasar"
}

fun clock(seconds: Int) = "%02d:%02d".format(seconds / 60, seconds % 60)

// ---------- Sobrecarga ----------

/** Días con tres o más tareas pendientes: los candidatos que después mira la IA. */
fun busyDays(todos: List<Todo>, zone: ZoneId = ZoneId.systemDefault()): Map<LocalDate, List<Todo>> = todos
    .filter { it.isOpen && it.due != null }.groupBy { it.due!!.atZone(zone).toLocalDate() }
    .filterValues { it.size >= 3 }.toSortedMap()
