package app.apunta.ui

import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.lifecycle.compose.LifecycleResumeEffect
import app.apunta.BuildConfig
import app.apunta.R
import app.apunta.data.AuthStore
import app.apunta.data.Connectivity
import app.apunta.data.Moodle
import app.apunta.data.PendingLink
import app.apunta.data.SaveResult
import app.apunta.data.TelegramLink
import app.apunta.data.appScope
import app.apunta.data.logError
import app.apunta.logic.columns
import app.apunta.logic.hostOf
import app.apunta.logic.local
import app.apunta.logic.moodleSummary
import app.apunta.logic.moodleUrlProblem
import app.apunta.logic.text
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private const val BOT = BuildConfig.TELEGRAM_BOT
private const val WAIT_FOR = 2 * 60 * 1000L

private val COMMANDS = listOf(
    "/hoy" to "lo que vence hoy y lo atrasado",
    "/semana" to "los próximos 7 días",
    "/gastos" to "lo gastado esta semana",
    "/quiz" to "preguntas del último PDF",
)

@Composable
fun TelegramStep(linked: Boolean) = if (linked) LinkedTelegram() else LinkTelegram()

@Composable
private fun LinkTelegram() = Column(verticalArrangement = Arrangement.spacedBy(1.5.rem)) {
    val context = LocalContext.current
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var waitUntil by rememberSaveable { mutableLongStateOf(0L) }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<Pair<Tone, String>?>(null) }
    val (copied, copy) = rememberCopy()
    val link = TelegramLink.active(now)
    val online = Connectivity.online

    LaunchedEffect(Unit) {
        while (true) {
            now = System.currentTimeMillis()
            delay(1_000)
        }
    }
    // Al volver de Telegram, también si el sistema cerró la app entre medias
    LifecycleResumeEffect(Unit) {
        if (TelegramLink.active() != null) waitUntil = System.currentTimeMillis() + WAIT_FOR
        onPauseOrDispose {}
    }
    LaunchedEffect(waitUntil) {
        while (System.currentTimeMillis() < waitUntil) {
            AuthStore.fetchProfile()
            delay(4_000)
        }
    }
    fun withCode(then: (PendingLink) -> Unit) {
        busy = true
        message = null
        appScope.launch {
            try {
                then(TelegramLink.code())
                now = System.currentTimeMillis()
                waitUntil = now + WAIT_FOR
            } catch (e: Exception) {
                logError("No se pudo crear el código de Telegram", e)
                message = Tone.Error to "No se pudo generar el código. Inténtalo de nuevo en unos segundos."
            } finally {
                busy = false
            }
        }
    }

    Way("Desde este teléfono") {
        Muted("Abre el bot con tu enlace y pulsa **Iniciar**. La cuenta se vincula sola.")
        AppButton("Abrir Telegram", ButtonKind.Primary, icon = R.drawable.hi_arrow_top_right_on_square, enabled = !busy && online) {
            withCode { if (!context.openLink("https://t.me/$BOT?start=${it.code}")) message = Tone.Error to "No se pudo abrir Telegram. Usa el código." }
        }
    }
    Way("Con un código") {
        if (link == null) {
            Muted("Si Telegram está en otro dispositivo, genera un código de un solo uso.")
            AppButton(if (busy) "Generando…" else "Generar código", ButtonKind.Secondary, enabled = !busy && online) { withCode {} }
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(0.75.rem), verticalAlignment = Alignment.CenterVertically) {
                val shape = RoundedCornerShape(8.dp)
                Text(
                    "${link.code.take(3)} ${link.code.drop(3)}",
                    Modifier.background(colors.gray50, shape).border(1.dp, colors.line, shape).padding(0.875.rem, 0.375.rem)
                        .semantics { contentDescription = "Código ${link.code.toList().joinToString(" ")}" },
                    fontSize = 1.5.remSp, fontWeight = FontWeight.Bold, letterSpacing = 0.08.em,
                )
                LinkText(if (copied) "Copiado" else "Copiar", fontSize = 0.875.remSp) { copy(link.code) }
            }
            Muted("1. Busca **@$BOT** en Telegram\n2. Envía **/link ${link.code}**")
            var checking by remember { mutableStateOf(false) }
            CardActions {
                AppButton(if (checking) "Comprobando…" else "Ya lo envié", ButtonKind.Secondary, enabled = !checking && online) {
                    checking = true
                    message = null
                    appScope.launch {
                        AuthStore.fetchProfile()
                        if (AuthStore.profile?.telegramId == null) message = Tone.Info to "Todavía no aparece. Comprueba que enviaste /link ${link.code} a @$BOT."
                        checking = false
                    }
                }
                val left = (link.expiresAt - now + 999) / 1000
                Text("Caduca en ${left / 60}:${"%02d".format(left % 60)}", fontSize = 0.75.remSp, color = colors.gray500)
            }
        }
    }
    message?.let { (tone, text) -> Note(text, tone) }
        ?: if (link != null && now < waitUntil) Note("Esperando a que confirmes en Telegram…", Tone.Info) else Unit
}

@Composable
private fun Way(title: String, content: @Composable () -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(0.5.rem)) {
    Text(title, Modifier.semantics { heading() }, fontWeight = FontWeight.SemiBold)
    content()
}

@Composable
private fun LinkedTelegram() = Column(verticalArrangement = Arrangement.spacedBy(1.rem)) {
    var confirming by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    Muted("Escribe o manda un audio al bot y se crea la tarea aquí, con su fecha. También puedes mandarle una foto de la pizarra, un ticket o un PDF de apuntes.")
    Column(verticalArrangement = Arrangement.spacedBy(0.5.rem)) {
        for ((command, text) in COMMANDS) Row(horizontalArrangement = Arrangement.spacedBy(0.5.rem), verticalAlignment = Alignment.CenterVertically) {
            Text(
                command, Modifier.background(colors.surfaceMuted, RoundedCornerShape(6.dp)).padding(0.375.rem, 0.125.rem),
                fontSize = 0.875.remSp, fontFamily = FontFamily.Monospace,
            )
            Muted(text)
        }
    }
    if (!confirming) LinkText("Desvincular Telegram", fontSize = 0.875.remSp, color = colors.errorInk) { confirming = true }
    else ConfirmPanel(
        "¿Desvincular Telegram?", "Dejarás de recibir avisos y el bot no podrá crear tareas en tu cuenta hasta que vuelvas a vincularlo.",
        if (busy) "Desvinculando…" else "Desvincular", enabled = true, busy = busy, onCancel = { confirming = false },
        onConfirm = {
            busy = true
            appScope.launch {
                report(AuthStore.updateProfile(columns("telegram_id" to null)), "Telegram desvinculado", "No se pudo desvincular. Inténtalo de nuevo.")
                busy = false
            }
        },
    )
}

@Composable
fun MoodleStep(url: String?) = if (url.isNullOrBlank()) ConnectMoodle() else ConnectedMoodle(url)

private fun saveMoodleUrl(url: String?, saved: String, failed: String, then: suspend (Boolean) -> Unit) = appScope.launch {
    val result = AuthStore.updateProfile(columns("moodle_ical_url" to url))
    report(result, saved, failed)
    then(result == SaveResult.Saved)
}

@Composable
private fun ConnectMoodle() = Column(verticalArrangement = Arrangement.spacedBy(1.rem)) {
    var url by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    val shape = RoundedCornerShape(8.dp)
    Column(Modifier.fillMaxWidth().background(colors.gray50, shape).border(1.dp, colors.line, shape).padding(1.rem, 0.875.rem)) {
        Text("Dónde está el enlace", Modifier.padding(bottom = 0.375.rem), fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold)
        Muted("1. Entra en tu Moodle y abre **Calendario**\n2. Pulsa **Exportar calendario** (o «iCal»)\n3. Elige todos los eventos y copia la URL que te da")
    }
    val connect = {
        val typed = url.trim()
        val problem = moodleUrlProblem(typed)
        focus.clearFocus()
        if (problem != null) Toasts.error(problem)
        else {
            busy = true
            saveMoodleUrl(typed, "URL de Moodle guardada correctamente", "Error al guardar la configuración de Moodle") { saved ->
                busy = false
                if (saved) Moodle.sync()
            }
        }
    }
    Labeled("Enlace del calendario") {
        AppTextField(
            url, { url = it }, "Enlace del calendario", Modifier.fillMaxWidth(), "https://campus.tu-universidad.edu/calendar/export_execute.php?…",
            keyboard = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Done), actions = KeyboardActions(onDone = { if (url.isNotBlank()) connect() }),
        )
    }
    AppButton(if (busy) "Conectando…" else "Conectar y traer entregas", ButtonKind.Primary, enabled = url.isNotBlank() && !busy) { connect() }
}

@Composable
private fun ConnectedMoodle(url: String) = Column(verticalArrangement = Arrangement.spacedBy(1.rem)) {
    var confirming by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    Fact("Calendario", hostOf(url) ?: url)
    Fact("Última sincronización", Moodle.lastSync?.local()?.text("d MMM, HH:mm") ?: "En esta sesión, todavía no")
    Moodle.result?.let {
        if (it.error != null) Note("La sincronización falló. ${it.error}".trim(), Tone.Error) else Note(moodleSummary(it.added, it.skipped), Tone.Ok)
    }
    if (!confirming) CardActions {
        AppButton(
            if (Moodle.syncing) "Sincronizando…" else "Sincronizar ahora", ButtonKind.Primary, icon = R.drawable.hi_arrow_path, enabled = !Moodle.syncing && Connectivity.online,
        ) { appScope.launch { Moodle.sync() } }
        LinkText("Desconectar Moodle", fontSize = 0.875.remSp, color = colors.errorInk, enabled = !Moodle.syncing) { confirming = true }
    } else ConfirmPanel(
        "¿Desconectar Moodle?", "Las tareas que ya importaste se quedan; solo dejarán de llegar las nuevas.",
        if (busy) "Desconectando…" else "Desconectar", enabled = true, busy = busy, onCancel = { confirming = false },
        onConfirm = {
            busy = true
            saveMoodleUrl(null, "Configuración de Moodle eliminada", "Error al eliminar la configuración") {
                busy = false
                if (AuthStore.profile?.moodleUrl == null) Moodle.reset()
            }
        },
    )
}

@Composable
private fun Fact(name: String, value: String) = Column {
    Text(name, fontSize = 0.75.remSp, fontWeight = FontWeight.SemiBold, color = colors.gray500)
    Text(value, Modifier.padding(top = 0.125.rem), maxLines = 1, overflow = TextOverflow.Ellipsis)
}
