package app.apunta.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import app.apunta.BuildConfig
import app.apunta.R
import app.apunta.data.AuthStore
import app.apunta.data.CalendarFeed
import app.apunta.data.Connectivity
import app.apunta.data.appScope
import app.apunta.data.logError
import app.apunta.logic.calendarFeedUrls
import app.apunta.logic.cleanTotpCode
import app.apunta.logic.local
import app.apunta.logic.parseQr
import app.apunta.logic.text
import io.github.jan.supabase.auth.user.UserMfaFactor
import java.time.Instant
import kotlin.math.roundToInt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
private fun CardError(text: String?) {
    text?.let { Text(it, Modifier.padding(top = 0.625.rem).semantics { liveRegion = LiveRegionMode.Assertive }, fontSize = 0.875.remSp, color = colors.errorInk) }
}

@Composable
fun CalendarCard() = SettingsCard("Tus entregas en tu calendario") {
    val context = LocalContext.current
    var token by rememberSaveable { mutableStateOf<String?>(null) }
    var loaded by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val (copied, copy) = rememberCopy()
    val online = Connectivity.online

    LaunchedEffect(online) {
        if (loaded) return@LaunchedEffect
        try {
            token = CalendarFeed.token()
            loaded = true
            error = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            logError("No se pudo cargar el enlace del calendario", e)
            error = "No se pudo cargar el enlace del calendario."
        }
    }
    fun change(failed: String, block: suspend () -> Unit) {
        busy = true
        error = null
        appScope.launch {
            try {
                block()
            } catch (e: Exception) {
                logError("Enlace del calendario", e)
                error = failed
            } finally {
                busy = false
            }
        }
    }
    val create = {
        change("No se pudo crear el enlace. Inténtalo de nuevo.") {
            val replacing = token != null
            token = CalendarFeed.create()
            Toasts.success(if (replacing) "Enlace cambiado: el anterior ya no funciona" else "Enlace creado")
        }
    }
    val lead = Modifier.padding(top = 0.125.rem, bottom = 0.875.rem)
    val urls = token?.let { calendarFeedUrls(BuildConfig.SUPABASE_URL, it) }
    when {
        !loaded -> if (error == null) Muted("Cargando…", Modifier.padding(top = 0.125.rem))
        urls == null -> {
            Muted("Un enlace privado para suscribirte desde Google Calendar, el calendario del iPhone u Outlook. Se mantiene al día solo.", lead)
            AppButton(if (busy) "Creando…" else "Crear enlace", ButtonKind.Secondary, icon = R.drawable.hi_calendar_days, enabled = !busy && online, onClick = create)
        }
        else -> {
            Muted("Tus entregas pendientes aparecen como un aviso de 30 minutos antes de la hora límite. Google Calendar puede tardar unas horas en mostrar los cambios.", lead)
            CardActions {
                AppButton("Añadir a Google Calendar", ButtonKind.Primary, icon = R.drawable.hi_calendar_days) {
                    if (!context.openLink(urls.google)) error = "No hay un navegador para abrirlo. Copia el enlace."
                }
                AppButton(if (copied) "Copiado" else "Copiar enlace", ButtonKind.Secondary, icon = R.drawable.hi_clipboard_document) { copy(urls.https) }
            }
            Muted(
                "Google solo deja suscribirse desde su web de ordenador, así que en el móvil se abre en pequeño: amplía y pulsa **Añadir**. Si te resulta " +
                    "incómodo, hazlo desde el ordenador con la misma cuenta de Google. Después aparece solo en la app de Google Calendar.",
                Modifier.padding(top = 0.625.rem),
            )
            Muted(
                "Quien tenga el enlace ve los títulos de tus entregas. Si lo compartiste sin querer, cámbialo: el anterior dejará de funcionar.",
                Modifier.padding(top = 0.625.rem),
            )
            CardActions(Modifier.padding(top = 0.5.rem)) {
                LinkText("Cambiar por uno nuevo", fontSize = 0.875.remSp, enabled = !busy && online, onClick = create)
                LinkText("Quitar el enlace", fontSize = 0.875.remSp, color = colors.errorInk, enabled = !busy && online) {
                    change("No se pudo quitar el enlace. Inténtalo de nuevo.") {
                        CalendarFeed.disable()
                        token = null
                        Toasts.success("Enlace quitado: los calendarios suscritos dejarán de actualizarse")
                    }
                }
            }
        }
    }
    CardError(error)
}

@Composable
fun SecurityCard() = SettingsCard("Verificación en dos pasos") {
    val context = LocalContext.current
    var checked by remember { mutableStateOf(false) }
    var factor by remember { mutableStateOf<UserMfaFactor?>(null) }
    // Guardados: para añadir la cuenta hay que salir a la app autenticadora, y el sistema puede cerrar esta
    var enrolling by rememberSaveable { mutableStateOf<String?>(null) }
    var secret by rememberSaveable { mutableStateOf("") }
    var uri by rememberSaveable { mutableStateOf("") }
    var qr by rememberSaveable { mutableStateOf<FloatArray?>(null) }
    var code by rememberSaveable { mutableStateOf("") }
    var turningOff by rememberSaveable { mutableStateOf(false) }
    val sending = rememberSending()
    val (copied, copy) = rememberCopy()
    val online = Connectivity.online
    val lead = Modifier.padding(top = 0.125.rem, bottom = 0.875.rem)

    suspend fun load() {
        factor = AuthStore.verifiedFactor()
        checked = true
    }
    LaunchedEffect(online) {
        if (checked) return@LaunchedEffect
        try {
            load()
            sending.error = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            logError("Verificación en dos pasos", e)
            sending.error = "No se pudo comprobar la verificación en dos pasos."
        }
    }

    val current = factor
    val pending = enrolling
    when {
        pending != null -> {
            val confirm = {
                sending.send(null, "El código no es válido. Inténtalo de nuevo.") {
                    val typed = code
                    code = ""
                    AuthStore.confirmTotp(pending, typed)
                    enrolling = null
                    Toasts.success("Verificación en dos pasos activada")
                    load()
                }
            }
            Muted("1. Añade la cuenta a tu app autenticadora: ábrela desde aquí o, si la tienes en otro móvil, escanea este código.\n2. Escribe el código de 6 cifras que te muestra.", lead)
            AppButton("Abrir mi app autenticadora", ButtonKind.Secondary, icon = R.drawable.hi_arrow_top_right_on_square) {
                if (!context.openLink(uri)) sending.error = "No hay ninguna app autenticadora en este teléfono. Instala una o usa la clave."
            }
            qr?.let { Qr(it, Modifier.padding(top = 1.rem)) }
            Muted("¿No puedes escanearlo? Escribe esta clave:", Modifier.padding(top = 1.rem))
            SelectionContainer { Text(secret.chunked(4).joinToString(" "), fontFamily = FontFamily.Monospace, fontSize = 0.9375.remSp) }
            LinkText(if (copied) "Copiada" else "Copiar la clave", fontSize = 0.875.remSp) { copy(secret) }
            Column(Modifier.padding(top = 0.5.rem).width(12.rem), Arrangement.spacedBy(0.5.rem)) {
                Text("Código de la app", fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = colors.gray800)
                AppTextField(
                    code, { code = cleanTotpCode(it) }, "Código de la app", Modifier.fillMaxWidth().semantics { contentType = ContentType.SmsOtpCode }, "123456", !sending.busy,
                    keyboard = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done),
                    actions = KeyboardActions(onDone = { if (code.length == 6) confirm() }),
                )
            }
            Muted(
                "Si pierdes el móvil con la app no podrás entrar. Guarda la clave de arriba en un lugar seguro: con ella puedes volver a añadir la cuenta en otro móvil.",
                Modifier.padding(vertical = 1.rem), colors.amberInk,
            )
            CardActions {
                AppButton(if (sending.busy) "Comprobando…" else "Activar la verificación", ButtonKind.Primary, enabled = !sending.busy && code.length == 6, onClick = confirm)
                AppButton("Cancelar", ButtonKind.Secondary, enabled = !sending.busy) {
                    enrolling = null
                    sending.error = null
                    // El intento a medias no sirve; si esto falla, se quita al empezar el siguiente
                    appScope.launch { runCatching { AuthStore.unenroll(pending, verified = false) } }
                }
            }
        }
        !checked -> if (sending.error == null) Muted("Cargando…", Modifier.padding(top = 0.125.rem))
        current == null -> {
            Muted(
                "Además de la contraseña, al entrar te pediremos un código de una app autenticadora (Google Authenticator, Microsoft Authenticator, 1Password…). " +
                    "Así nadie entra solo con tu contraseña.",
                lead,
            )
            AppButton(if (sending.busy) "Preparando…" else "Activar", ButtonKind.Secondary, icon = R.drawable.hi_shield_check, enabled = !sending.busy && online) {
                sending.send(null, "No se pudo empezar a activarla. Inténtalo de nuevo.") {
                    val started = AuthStore.enrollTotp()
                    secret = started.data.secret
                    uri = started.data.uri
                    qr = parseQr(started.data.qrCode)
                    code = ""
                    enrolling = started.id
                }
            }
        }
        else -> {
            Row(lead, Arrangement.spacedBy(0.375.rem)) {
                HeroIcon(R.drawable.hi_check_circle, colors.successInk)
                val since = java.time.Instant.ofEpochMilli(current.createdAt.toEpochMilliseconds()).local().text("d 'de' MMMM 'de' yyyy")
                Muted("Activada desde el $since. Al entrar en un dispositivo nuevo te pediremos el código.")
            }
            if (!turningOff) LinkText("Desactivar", fontSize = 0.875.remSp, color = colors.errorInk, enabled = !sending.busy && online) { turningOff = true }
            else {
                Muted("¿Desactivarla? Bastará con la contraseña para entrar.", Modifier.padding(bottom = 0.5.rem), colors.gray700)
                CardActions {
                    AppButton(if (sending.busy) "Desactivando…" else "Sí, desactivar", ButtonKind.Danger, enabled = !sending.busy) {
                        sending.send(null, "No se pudo desactivar. Inténtalo de nuevo.") {
                            AuthStore.unenroll(current.id, verified = true)
                            factor = null
                            turningOff = false
                            Toasts.success("Verificación en dos pasos desactivada")
                        }
                    }
                    AppButton("Cancelar", ButtonKind.Secondary, enabled = !sending.busy) { turningOff = false }
                }
            }
        }
    }
    CardError(sending.error)
}

/** Siempre sobre blanco, también en oscuro, para que lo lea la cámara. */
@Composable
private fun Qr(qr: FloatArray, modifier: Modifier) {
    val shape = RoundedCornerShape(10.dp)
    Canvas(
        modifier.background(Color.White, shape).border(1.dp, colors.line, shape).padding(0.5.rem).size(168.dp)
            .semantics { contentDescription = "Código QR para la app autenticadora" },
    ) {
        val scale = size.width / qr[0]
        for (i in 1 until qr.size step 3) {
            // Redondeado al píxel: si no, quedan rayas claras entre los cuadros
            val left = (qr[i] * scale).roundToInt()
            val top = (qr[i + 1] * scale).roundToInt()
            drawRect(
                Color.Black, Offset(left.toFloat(), top.toFloat()),
                Size(((qr[i] + qr[i + 2]) * scale).roundToInt() - left.toFloat(), ((qr[i + 1] + qr[i + 2]) * scale).roundToInt() - top.toFloat()),
            )
        }
    }
}
