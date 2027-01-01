package app.apunta.logic

import app.apunta.data.Profile
import java.net.URLEncoder

enum class StepId(val title: String) {
    Name("Tu nombre"),
    Telegram("Vincular Telegram"),
    Moodle("Conectar Moodle"),
    Alerts("Avisos y presupuesto"),
}

enum class StepState(val label: String) { Done("Hecho"), Next("Siguiente"), Pending("Pendiente") }

data class SetupStep(val id: StepId, val state: StepState, val summary: String)

/** Los pasos de la puesta a punto: el primero sin hacer es el siguiente. */
fun setupSteps(profile: Profile?, email: String?, phone: Boolean): List<SetupStep> {
    val name = profile?.fullName?.ifBlank { null }
    val telegram = profile?.telegramId != null
    val moodle = profile?.moodleUrl?.ifBlank { null }
    val alerts = profile?.alertsOn == true
    val budget = profile?.weeklyBudget?.let { " · ${formatMoney(it)} por semana" }.orEmpty()
    val steps = listOf(
        Triple(StepId.Name, name != null, if (name != null) listOfNotNull(name, email).joinToString(" · ") else "Así te saludan Apunta y el bot"),
        Triple(
            StepId.Telegram, telegram,
            if (telegram) "Vinculado: el bot crea tus tareas y te manda los avisos" else "Para crear tareas con un audio y recibir los avisos",
        ),
        Triple(
            StepId.Moodle, moodle != null,
            if (moodle != null) "Conectado a ${hostOf(moodle) ?: moodle}" else "Pega el enlace del calendario y tus entregas llegan solas",
        ),
        Triple(
            StepId.Alerts, alerts && (telegram || phone),
            when {
                !alerts -> "Desactivados: no te llegará ningún aviso"
                !telegram && !phone -> "Activados; permite las notificaciones o vincula Telegram"
                else -> "Urgentes con 72 h de margen, " + listOfNotNull("aquí".takeIf { phone }, "por Telegram".takeIf { telegram }).joinToString(" y ")
            } + budget,
        ),
    )
    val next = steps.firstOrNull { !it.second }?.first
    return steps.map { (id, done, summary) -> SetupStep(id, if (done) StepState.Done else if (id == next) StepState.Next else StepState.Pending, summary) }
}

/** La frase bajo el saludo: qué falta para sacarle partido. */
fun setupLead(steps: List<SetupStep>, alertsOn: Boolean): String {
    val missing = steps.filter { it.state != StepState.Done }.map { it.id }
    val names = missing.mapNotNull {
        when (it) {
            StepId.Name -> "poner tu nombre"
            StepId.Telegram -> "vincular Telegram"
            StepId.Moodle -> "conectar Moodle"
            // Con los avisos puestos y Telegram sin vincular, lo que falta es Telegram: ya está dicho
            StepId.Alerts -> "activar los avisos".takeUnless { alertsOn && StepId.Telegram in missing }
        }
    }
    if (names.isEmpty()) return "Todo listo: tus entregas llegan de Moodle y Apunta te avisa a tiempo."
    val list = if (names.size == 1) names[0] else names.dropLast(1).joinToString(", ") + " y " + names.last()
    return "Te falta $list para sacarle todo el partido a Apunta."
}

data class FeedUrls(val https: String, val google: String)

/** El calendario suscribible: el enlace y el que lo añade a Google Calendar (que lo pide como webcal). */
fun calendarFeedUrls(supabaseUrl: String, token: String): FeedUrls {
    val https = "${supabaseUrl.trimEnd('/')}/functions/v1/calendar-feed?token=$token"
    return FeedUrls(https, "https://calendar.google.com/calendar/r?cid=" + URLEncoder.encode(https.replace(Regex("^https?"), "webcal"), "UTF-8"))
}

/** El QR de Supabase llega como un SVG de cuadrados: de ahí salen su lado y, de tres en tres, x, y y tamaño de cada negro. */
fun parseQr(svg: String): FloatArray? {
    fun String.number(name: String) = Regex("""\b$name="([\d.]+)""").find(this)?.groupValues?.get(1)?.toFloat()
    val side = Regex("<svg[^>]*>").find(svg)?.value?.number("width") ?: return null
    val modules = Regex("<rect[^>]*>").findAll(svg).map { it.value }.filter { "black" in it }
        .flatMap { listOfNotNull(it.number("x"), it.number("y"), it.number("width")) }.toList()
    return if (modules.isEmpty() || modules.size % 3 != 0) null else floatArrayOf(side) + modules
}
