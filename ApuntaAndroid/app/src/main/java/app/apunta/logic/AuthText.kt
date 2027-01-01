package app.apunta.logic

import java.time.LocalDate
import java.time.ZoneOffset
import java.util.Base64
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

private fun String.hits(pattern: String) = Regex(pattern, RegexOption.IGNORE_CASE).containsMatchIn(this)

/** Los errores de Supabase Auth en español y con qué hacer. `message` y `status` son los del servidor. */
fun authErrorText(message: String, status: Int?, fallback: String): String = when {
    message.hits("for security purposes|rate limit|too many") || status == 429 ->
        Regex("""after (\d+) seconds?""", RegexOption.IGNORE_CASE).find(message)
            ?.let { "Espera ${it.groupValues[1]} segundos antes de pedir otro correo." }
            ?: "Has pedido demasiados correos seguidos. Espera unos minutos."
    message.hits("should be different|same.*password") -> "La contraseña nueva tiene que ser distinta de la anterior."
    message.hits("""at least \d+ characters|password should be|weak password""") ->
        "La contraseña es demasiado corta o fácil de adivinar. Usa al menos 6 caracteres."
    // Antes que la regla de enlaces: «Invalid TOTP code» también contiene «otp»
    message.hits("totp|mfa|challenge|factor") ->
        if (message.hits("expired")) "El código caducó. Escribe el que muestra ahora la app."
        else "El código no es válido. Comprueba que es el actual e inténtalo de nuevo."
    message.hits("expired|invalid.*(token|otp|link)|token.*(invalid|not found)|otp") ->
        "El enlace caducó o ya se usó. Pide uno nuevo."
    message.hits("invalid login credentials") -> "Correo o contraseña incorrectos."
    message.hits("email not confirmed") -> "Primero confirma tu correo con el enlace que te enviamos."
    else -> fallback
}

/** El nivel `aal` del token (aal1 si no se puede leer): aal2 es que ya se puso el código de dos pasos. */
fun tokenAal(accessToken: String): String = runCatching {
    val payload = String(Base64.getUrlDecoder().decode(accessToken.split('.')[1]))
    Json.parseToJsonElement(payload).jsonObject["aal"]!!.jsonPrimitive.content
}.getOrDefault("aal1")

/** Solo seis cifras (se aceptan espacios al pegarlo). */
fun cleanTotpCode(value: String) = value.filter { it in '0'..'9' }.take(6)

enum class ExampleTone { Urgent, Soon }

data class ExampleDay(
    val name: String,
    val number: Int,
    val isToday: Boolean,
    val task: String?,
    val chip: Pair<String, ExampleTone>?,
)

/** Hoy y los dos días siguientes, con entregas inventadas: lo que cabe de la semana de ejemplo en un móvil. */
fun exampleDays(today: LocalDate): List<ExampleDay> = List(3) { offset ->
    val date = today.plusDays(offset.toLong()).atStartOfDay(ZoneOffset.UTC)
    ExampleDay(
        name = if (offset == 0) "Hoy" else date.text("EEE"),
        number = date.dayOfMonth,
        isToday = offset == 0,
        task = listOf("Leer capítulo 4", "Examen parcial de cálculo", null)[offset],
        chip = if (offset == 1) "Urgente" to ExampleTone.Urgent else null,
    )
}
