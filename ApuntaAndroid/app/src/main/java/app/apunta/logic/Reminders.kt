package app.apunta.logic

import app.apunta.data.parseInstant
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import kotlin.math.roundToInt

/** Recordatorios de una tarea (todos.reminders): antes de la fecha límite o a una hora exacta. */
sealed interface Reminder {
    data class Before(val minutes: Int) : Reminder
    data class At(val time: Instant) : Reminder
}

/** Los dos límites son los de la base de datos (valid_todo_reminders). */
const val MAX_REMINDERS = 5
private const val MAX_BEFORE_MINUTES = 30 * 24 * 60

val REMINDER_PRESETS = listOf(
    0 to "A la hora de entrega",
    60 to "1 hora antes",
    180 to "3 horas antes",
    1440 to "1 día antes",
    2880 to "2 días antes",
    10080 to "1 semana antes",
)

/** Lo guardado en la tarea, quedándose solo con lo que tiene forma de recordatorio. */
fun parseReminders(value: JsonElement?): List<Reminder> = (value as? JsonArray).orEmpty().mapNotNull { item ->
    val fields = item as? JsonObject ?: return@mapNotNull null
    val before = (fields["before"] as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull
    val at = (fields["at"] as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull
    when {
        before != null && before in 0..MAX_BEFORE_MINUTES -> Reminder.Before(before)
        at != null -> runCatching { Reminder.At(parseInstant(at)) }.getOrNull()
        else -> null
    }
}.take(MAX_REMINDERS)

fun List<Reminder>.toJson() = JsonArray(
    map {
        when (it) {
            is Reminder.Before -> JsonObject(mapOf("before" to JsonPrimitive(it.minutes)))
            is Reminder.At -> JsonObject(mapOf("at" to JsonPrimitive(it.time.toString())))
        }
    },
)

/** Añade sin repetir y sin pasar del máximo. */
fun List<Reminder>.adding(reminder: Reminder) =
    if (size >= MAX_REMINDERS || reminder in this) this else this + reminder

/** Cuándo suena (null si es relativo y la tarea no tiene fecha límite). */
fun Reminder.time(due: Instant?): Instant? = when (this) {
    is Reminder.At -> time
    is Reminder.Before -> due?.minus(Duration.ofMinutes(minutes.toLong()))
}

/** El próximo aviso que todavía va a sonar. */
fun nextReminder(value: JsonElement?, due: Instant?, now: Instant): Instant? =
    parseReminders(value).mapNotNull { it.time(due) }.filter { it > now }.minOrNull()

/** Ya no va a sonar: relativo sin fecha límite o con la hora ya pasada. */
fun Reminder.isSilent(due: Instant?, now: Instant): Boolean = time(due).let { it == null || it <= now }

/** Lo atrasado más de esto ya no sirve de aviso; es el mismo margen que usa el servidor. */
private val TOO_LATE: Duration = Duration.ofHours(6)

/** ¿Toca avisar? Algún recordatorio cayó después de `since` (hasta donde ya se avisó) y no más tarde de `now`. */
fun remindersDue(value: JsonElement?, due: Instant?, since: Instant, now: Instant): Boolean {
    val from = maxOf(since, now - TOO_LATE)
    return parseReminders(value).mapNotNull { it.time(due) }.any { it > from && it <= now }
}

/** «Vence en 2 h · martes, 8 dic, 23:59» o, sin fecha, solo el recordatorio. */
fun dueLine(due: Instant?, now: Instant, zone: ZoneId = ZoneId.systemDefault()): String {
    if (due == null) return "Te pediste un recordatorio de esta tarea"
    val minutes = (Duration.between(now, due).toMillis() / 60_000.0).roundToInt()
    val hours = (minutes / 60.0).roundToInt()
    val left = when {
        minutes < 0 -> return "Venció el ${due.local(zone).text(DUE_PATTERN)}"
        minutes == 0 -> "Vence ahora"
        minutes < 60 -> "Vence en $minutes min"
        hours < 48 -> "Vence en $hours h"
        else -> "Vence en ${(hours / 24.0).roundToInt()} días"
    }
    return "$left · ${due.local(zone).text(DUE_PATTERN)}"
}

private const val DUE_PATTERN = "EEEE, d MMM, HH:mm"

/**
 * «Posponer»: un recordatorio a esa hora en la propia tarea, para que también se vea en la web. Ocupa el sitio de
 * las horas exactas ya pasadas; si aun así no cabe, el de un aviso que ya sonó.
 */
fun List<Reminder>.snoozed(until: Instant, due: Instant?, now: Instant): List<Reminder> {
    val kept = filterNot { it is Reminder.At && it.isSilent(due, now) }
    val full = kept.size >= MAX_REMINDERS
    val dropped = if (full) kept.firstOrNull { it.isSilent(due, now) } ?: kept.last() else null
    return (kept - listOfNotNull(dropped).toSet()).adding(Reminder.At(until))
}
