package app.apunta.logic

import app.apunta.data.Priority
import app.apunta.data.Status
import app.apunta.data.parseInstant
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import java.net.URI
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** Un evento del calendario de Moodle tal como lo devuelve la función sync-moodle. */
@Serializable
data class MoodleEvent(
    val uid: String,
    val summary: String,
    val description: String? = null,
    val dtstart: String,
    val categories: List<String> = emptyList(),
    val url: String? = null,
)

private val EXCLUDED = listOf("asistencia", "attendance", "sesión abierta", "session open")
private val TASK_CATEGORIES = listOf("assignment", "tarea", "quiz", "examen", "entrega")
private val TASK_TITLES = listOf("entrega", "fecha límite", "due", "vence", "tarea")

private fun String.hasAny(words: List<String>) = lowercase().let { text -> words.any { it in text } }

/** Lo que parece una entrega o todavía no ha pasado; las sesiones de asistencia, no. */
fun MoodleEvent.isAssignment(now: Instant) = !summary.hasAny(EXCLUDED) &&
    (categories.any { it.hasAny(TASK_CATEGORIES) } || summary.hasAny(TASK_TITLES) || parseInstant(dtstart) > now)

private fun priorityFor(due: Instant, now: Instant) = when (Duration.between(now, due).toMinutes() / 60.0) {
    in Double.NEGATIVE_INFINITY..<24.0 -> Priority.Urgent
    in 24.0..<72.0 -> Priority.High
    in 72.0..<168.0 -> Priority.Medium
    else -> Priority.Low
}

/** La fila de `todos` que se crea para el evento. */
fun MoodleEvent.toRow(userId: String, now: Instant): JsonObject {
    // «[Curso] Taller is due» → «Taller»
    val title = summary.replace(Regex("""^\[.*?]\s*"""), "").removeSuffix("is due").removeSuffix("vence").trim()
    return columns(
        "id" to UUID.randomUUID().toString(),
        "user_id" to userId,
        "title" to title.ifEmpty { summary },
        "description" to listOfNotNull(description?.ifEmpty { null }, url?.ifEmpty { null }?.let { "🔗 $it" }).joinToString("\n\n").ifEmpty { null },
        "due_date" to parseInstant(dtstart),
        "priority" to priorityFor(parseInstant(dtstart), now),
        "status" to Status.Pending,
        "moodle_uid" to uid,
    )
}

/** Qué le pasa al enlace del calendario, o null si sirve. */
fun moodleUrlProblem(url: String): String? = when {
    hostOf(url) == null -> "La URL no es válida"
    listOf("calendar", "ical", ".ics").none { it in url } -> "La URL no parece ser un calendario iCal válido"
    else -> null
}

fun hostOf(url: String?): String? = runCatching { URI(url!!).host }.getOrNull()

fun moodleSummary(added: Int, skipped: Int): String = when {
    added > 0 -> "$added ${if (added == 1) "entrega nueva" else "entregas nuevas"}" + if (skipped > 0) "; $skipped ya estaban." else "."
    skipped > 0 -> "Nada nuevo: las $skipped entregas ya estaban."
    else -> "No había entregas en el calendario."
}
