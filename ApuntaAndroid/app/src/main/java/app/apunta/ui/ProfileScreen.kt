package app.apunta.ui

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PersistableBundle
import android.provider.DocumentsContract
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import app.apunta.BuildConfig
import app.apunta.background.Push
import app.apunta.R
import app.apunta.data.AppUpdate
import app.apunta.data.AuthStore
import app.apunta.data.Connectivity
import app.apunta.data.Moodle
import app.apunta.data.TelegramLink
import app.apunta.data.TodosStore
import app.apunta.data.allExpenses
import app.apunta.data.appScope
import app.apunta.data.functionError
import app.apunta.data.isNetworkError
import app.apunta.data.logError
import app.apunta.data.parseInstant
import app.apunta.logic.SetupStep
import app.apunta.logic.StepId
import app.apunta.logic.StepState
import app.apunta.logic.columns
import app.apunta.logic.expensesCsv
import app.apunta.logic.formatMoney
import app.apunta.logic.local
import app.apunta.logic.setupLead
import app.apunta.logic.setupSteps
import app.apunta.logic.text
import app.apunta.logic.todosCsv
import app.apunta.logic.total
import java.time.LocalDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonPrimitive

enum class Tone { Ok, Info, Error }

/** Un aviso dentro de una tarjeta. */
@Composable
fun Note(text: String, tone: Tone, modifier: Modifier = Modifier) {
    val (fill, ink, icon) = when (tone) {
        Tone.Ok -> Triple(colors.successWash, colors.successInk, R.drawable.hi_check_circle)
        Tone.Info -> Triple(colors.accentWash, colors.accentInk, R.drawable.hi_information_circle)
        Tone.Error -> Triple(colors.errorWash, colors.errorInk, R.drawable.hi_exclamation_triangle)
    }
    Row(
        modifier.fillMaxWidth().background(fill, RoundedCornerShape(8.dp)).padding(0.875.rem, 0.625.rem).semantics { liveRegion = LiveRegionMode.Polite },
        Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically,
    ) {
        HeroIcon(icon, ink, 1.125.rem)
        Text(text, fontSize = 0.875.remSp, color = ink)
    }
}

/** La pregunta antes de quitar algo, en el mismo sitio donde estaba el botón. */
@Composable
fun ConfirmPanel(
    title: String, text: String, confirm: String, enabled: Boolean, busy: Boolean, onCancel: () -> Unit, onConfirm: () -> Unit,
    modifier: Modifier = Modifier, content: @Composable () -> Unit = {},
) {
    val shape = RoundedCornerShape(8.dp)
    Column(modifier.fillMaxWidth().background(colors.errorWash, shape).border(1.dp, colors.errorTint, shape).padding(1.25.rem, 1.rem)) {
        Text(title, Modifier.semantics { heading() }, fontWeight = FontWeight.SemiBold, color = colors.errorInk)
        Text(text, Modifier.padding(top = 0.25.rem, bottom = 0.875.rem), fontSize = 0.875.remSp, color = colors.errorInk)
        content()
        FlowRow(horizontalArrangement = Arrangement.spacedBy(0.5.rem), verticalArrangement = Arrangement.spacedBy(0.5.rem)) {
            AppButton("Cancelar", ButtonKind.Secondary, enabled = !busy, onClick = onCancel)
            AppButton(confirm, ButtonKind.Danger, enabled = enabled && !busy, onClick = onConfirm)
        }
    }
}

@Composable
fun SettingsCard(title: String, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    Column(Modifier.padding(top = 1.5.rem).fillMaxWidth().background(colors.surface, shape).border(1.dp, colors.line, shape).padding(1.25.rem, 1.rem)) {
        Text(title, Modifier.semantics { heading() }, fontWeight = FontWeight.SemiBold)
        content()
    }
}

/** El texto gris de las tarjetas; lo que va entre ** sale en negrita. */
@Composable
fun Muted(text: String, modifier: Modifier = Modifier, color: Color = colors.gray600) {
    val strong = colors.gray900
    Text(
        buildAnnotatedString {
            text.split("**").forEachIndexed { index, part ->
                if (index % 2 == 0) append(part) else withStyle(SpanStyle(strong, fontWeight = FontWeight.SemiBold)) { append(part) }
            }
        },
        modifier, fontSize = 0.875.remSp, color = color,
    )
}

@Composable
fun CardActions(modifier: Modifier = Modifier, content: @Composable () -> Unit) =
    FlowRow(modifier, Arrangement.spacedBy(0.5.rem), Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically) { content() }

/** Copiar y decir «Copiado» un momento. */
@Composable
fun rememberCopy(): Pair<Boolean, (String) -> Unit> {
    val context = LocalContext.current
    var times by remember { mutableStateOf(0) }
    var copied by remember { mutableStateOf(false) }
    LaunchedEffect(times) {
        if (times == 0) return@LaunchedEffect
        copied = true
        delay(2_000)
        copied = false
    }
    return copied to { text ->
        // Son códigos y enlaces privados: Android no los enseña en la vista previa del portapapeles
        val clip = ClipData.newPlainText("Apunta", text)
        if (Build.VERSION.SDK_INT >= 33) clip.description.extras = PersistableBundle().apply { putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true) }
        context.getSystemService(ClipboardManager::class.java).setPrimaryClip(clip)
        times++
    }
}

/** Abre un enlace fuera de la app; false si no hay con qué. */
fun Context.openLink(link: String): Boolean = try {
    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(link)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    true
} catch (_: ActivityNotFoundException) {
    false
}

@Composable
fun ProfileScreen(goExpenses: () -> Unit) {
    val profile = AuthStore.profile
    val email = AuthStore.session?.user?.email
    val steps = setupSteps(profile, email, Push.on)
    val linked = profile?.telegramId != null
    var open by rememberSaveable { mutableStateOf<StepId?>(null) }
    var started by rememberSaveable { mutableStateOf(false) }
    var wasLinked by rememberSaveable { mutableStateOf<Boolean?>(null) }

    LaunchedEffect(profile != null, linked) {
        if (profile == null) return@LaunchedEffect
        val pending = TelegramLink.active() != null
        // Se vinculó ahora, o mientras la app estaba cerrada
        if (linked && (wasLinked == false || pending)) {
            TelegramLink.clear(profile.id)
            Toasts.success("Telegram vinculado")
            open = steps.firstOrNull { it.state == StepState.Next }?.id
        } else if (!started) {
            open = if (pending) StepId.Telegram else steps.firstOrNull { it.state == StepState.Next }?.id
        }
        started = true
        wasLinked = linked
    }

    Column(
        Modifier.fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(1.rem, 1.5.rem)
            .padding(bottom = 1.5.rem + WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.widthIn(max = 770.dp).fillMaxWidth()) {
            val name = profile?.fullName?.trim()?.split(Regex("\\s+"))?.firstOrNull()?.ifEmpty { null }
            Text(if (name != null) "Hola, $name" else "Tu perfil", Modifier.semantics { heading() }, fontSize = 1.5.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.2.em)
            Text(setupLead(steps, profile?.alertsOn == true), Modifier.padding(top = 0.375.rem), color = colors.gray600)
            Progress(steps.count { it.state == StepState.Done }, steps.size)
            Column(verticalArrangement = Arrangement.spacedBy(0.75.rem)) {
                steps.forEachIndexed { index, step ->
                    Step(index + 1, step, open == step.id, { open = if (open == step.id) null else step.id }) {
                        when (step.id) {
                            StepId.Name -> NameStep(profile?.fullName.orEmpty(), email.orEmpty())
                            StepId.Telegram -> TelegramStep(linked)
                            StepId.Moodle -> MoodleStep(profile?.moodleUrl)
                            StepId.Alerts -> AlertsStep(profile?.alertsOn == true, linked, profile?.weeklyBudget, { open = StepId.Telegram }, goExpenses)
                        }
                    }
                }
            }
            AppearanceCard()
            CalendarCard()
            SecurityCard()
            DataCard()
            Account(profile?.createdAt, email.orEmpty())
        }
    }
}

@Composable
private fun Progress(done: Int, total: Int) = Row(
    Modifier.fillMaxWidth().padding(top = 1.25.rem, bottom = 1.5.rem), Arrangement.spacedBy(1.rem), Alignment.CenterVertically,
) {
    val part by animateFloatAsState(done.toFloat() / total)
    Box(
        Modifier.weight(1f).height(0.625.rem).clip(CircleShape).background(colors.surfaceMuted)
            .semantics { progressBarRangeInfo = ProgressBarRangeInfo(done.toFloat(), 0f..total.toFloat()) },
    ) { Box(Modifier.fillMaxHeight().fillMaxWidth(part).background(colors.accentStrong)) }
    Text("$done de $total listos", fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold)
}

@Composable
private fun Step(number: Int, step: SetupStep, open: Boolean, toggle: () -> Unit, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    Column(
        Modifier.fillMaxWidth().shadow(if (open) 4.dp else 1.dp, shape).background(colors.surface, shape)
            .border(1.dp, if (open) colors.accentTint else colors.line, shape).clip(shape),
    ) {
        Row(
            Modifier.fillMaxWidth().clickable(onClickLabel = if (open) "Cerrar" else "Abrir", role = Role.Button, onClick = toggle)
                .semantics { stateDescription = if (open) "Abierto" else "Cerrado" }.padding(1.rem, 0.875.rem),
            Arrangement.spacedBy(0.75.rem), Alignment.CenterVertically,
        ) {
            val (fill, ink) = when (step.state) {
                StepState.Done -> colors.successStrong to Color.White
                StepState.Next -> colors.accentStrong to Color.White
                StepState.Pending -> Color.Transparent to colors.gray500
            }
            Box(
                Modifier.size(2.rem).background(fill, CircleShape).then(if (step.state == StepState.Pending) Modifier.border(2.dp, colors.gray300, CircleShape) else Modifier),
                Alignment.Center,
            ) {
                if (step.state == StepState.Done) HeroIcon(R.drawable.hi_check, ink, 1.125.rem)
                else Text("$number", fontSize = 0.875.remSp, fontWeight = FontWeight.Bold, color = ink)
            }
            Column(Modifier.weight(1f)) {
                Text(
                    step.id.title, Modifier.semantics { heading() }, fontWeight = FontWeight.SemiBold, lineHeight = 1.3.em,
                    color = if (step.state == StepState.Done) colors.gray600 else colors.gray900,
                )
                Text(step.summary, Modifier.padding(top = 0.125.rem), fontSize = 0.875.remSp, lineHeight = 1.4.em, color = colors.gray600)
            }
            val (wash, pillInk) = when (step.state) {
                StepState.Done -> colors.successWash to colors.successInk
                StepState.Next -> colors.accentWash to colors.accentInk
                StepState.Pending -> colors.surfaceMuted to colors.gray600
            }
            Text(
                step.state.label, Modifier.background(wash, CircleShape).padding(0.625.rem, 0.1875.rem),
                fontSize = 0.75.remSp, fontWeight = FontWeight.SemiBold, color = pillInk, maxLines = 1,
            )
        }
        AnimatedVisibility(open, enter = fadeIn() + expandVertically(), exit = fadeOut() + shrinkVertically()) {
            Box(Modifier.padding(start = 1.rem, end = 1.rem, top = 0.25.rem, bottom = 1.25.rem)) { content() }
        }
    }
}

@Composable
private fun NameStep(saved: String, email: String) = Column(verticalArrangement = Arrangement.spacedBy(1.rem)) {
    var name by rememberSaveable(saved) { mutableStateOf(saved) }
    var saving by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    val changed = name.trim() != saved
    val save: () -> Unit = {
        focus.clearFocus()
        if (changed && !saving) {
            saving = true
            appScope.launch {
                report(AuthStore.updateProfile(columns("full_name" to name.trim().ifEmpty { null })), "Nombre guardado", "No se pudo guardar el nombre. Inténtalo de nuevo.")
                saving = false
            }
        }
    }
    Labeled("Nombre") {
        AppTextField(
            name, { name = it }, "Nombre", Modifier.fillMaxWidth(), "Cómo quieres que te llamemos",
            keyboard = KeyboardOptions(KeyboardCapitalization.Words, imeAction = ImeAction.Done), actions = KeyboardActions(onDone = { save() }),
        )
    }
    Labeled("Correo") {
        AppTextField(email, {}, "Correo", Modifier.fillMaxWidth(), enabled = false)
        Muted("El correo con el que entras no se puede cambiar.")
    }
    AppButton(if (saving) "Guardando…" else "Guardar nombre", ButtonKind.Primary, enabled = changed && !saving, onClick = save)
}

@Composable
private fun AlertsStep(on: Boolean, linked: Boolean, budget: Double?, linkTelegram: () -> Unit, goExpenses: () -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(1.rem)) {
    var saving by remember { mutableStateOf(false) }
    val (allowed, allow) = rememberNotifications()
    Row(
        Modifier.fillMaxWidth().toggleable(on, enabled = !saving, role = Role.Switch) { next ->
            saving = true
            appScope.launch {
                report(
                    AuthStore.updateProfile(columns("notification_enabled" to JsonPrimitive(next))),
                    if (next) "Avisos activados" else "Avisos desactivados", "No se pudo cambiar los avisos. Inténtalo de nuevo.",
                )
                saving = false
            }
        },
        Arrangement.spacedBy(1.rem),
    ) {
        Column(Modifier.weight(1f), Arrangement.spacedBy(0.25.rem)) {
            Text("Avisarme de las entregas", fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = colors.gray800)
            Muted(
                "Una vez por cada tarea urgente, cuando falten menos de 72 horas. Por Telegram llega además, el domingo por la noche, el resumen de tus " +
                    "gastos y de las entregas de la semana siguiente. Si a una tarea le pones recordatorios («Recordarme»), te avisa solo cuando elegiste.",
            )
        }
        val knob by animateDpAsState(if (on) 1.4375.rem else 0.1875.rem)
        Box(Modifier.padding(top = 0.125.rem).size(2.75.rem, 1.5.rem).background(if (on) colors.accentStrong else colors.gray300, CircleShape)) {
            Box(Modifier.offset(knob, 0.1875.rem).size(1.125.rem).background(colors.surface, CircleShape))
        }
    }
    val shape = RoundedCornerShape(10.dp)
    Column(Modifier.fillMaxWidth().border(1.dp, colors.line, shape)) {
        Channel(
            R.drawable.hi_bell_alert, "Notificaciones en este teléfono",
            when {
                !allowed -> "Desactivadas: aquí no llegará ningún aviso ni recordatorio."
                Push.on -> "Activadas: aquí llegan los avisos, y los recordatorios de tus tareas suenan también sin conexión."
                else -> "Los recordatorios de tus tareas suenan aquí, también sin conexión. Los avisos aún no: el teléfono no se ha podido registrar."
            },
        ) { if (!allowed) AppButton("Activar", ButtonKind.Secondary, onClick = allow) }
        HorizontalDivider(color = colors.line)
        Channel(R.drawable.hi_chat_bubble_left_right, "Telegram", if (linked) "Vinculado: los avisos llegan al bot." else "Sin vincular.") {
            if (!linked) LinkText("Vincular", fontSize = 0.875.remSp, onClick = linkTelegram)
        }
    }
    if (on && !linked && !Push.on) Note("No te llegará ningún aviso hasta que actives las notificaciones en este teléfono o vincules Telegram.", Tone.Info)
    HorizontalDivider(color = colors.line)
    Column {
        Muted(
            if (budget != null) "Presupuesto semanal: **${formatMoney(budget)}**. El resumen del domingo compara tus gastos con él."
            else "Sin presupuesto semanal. Si pones uno, el resumen del domingo te dice cuánto te queda.",
        )
        LinkText(if (budget != null) "Cambiar en Gastos" else "Ponerlo en Gastos", fontSize = 0.875.remSp, onClick = goExpenses)
    }
}

@Composable
private fun Channel(icon: Int, name: String, text: String, action: @Composable () -> Unit) = Row(
    Modifier.fillMaxWidth().padding(0.875.rem, 0.75.rem), Arrangement.spacedBy(1.rem), Alignment.CenterVertically,
) {
    Column(Modifier.weight(1f)) {
        Row(horizontalArrangement = Arrangement.spacedBy(0.375.rem), verticalAlignment = Alignment.CenterVertically) {
            HeroIcon(icon, colors.gray500, 1.125.rem)
            Text(name, fontSize = 0.9375.remSp, fontWeight = FontWeight.SemiBold)
        }
        Muted(text)
    }
    action()
}

@Composable
private fun AppearanceCard() = SettingsCard("Apariencia") {
    val context = LocalContext.current
    Muted("Se guarda en este dispositivo.", Modifier.padding(top = 0.125.rem, bottom = 0.875.rem))
    Segmented(
        ThemeChoice.entries, ThemeChoice.current, { it.label }, leading = { option, ink -> HeroIcon(option.icon, ink, 1.125.rem) },
    ) { ThemeChoice.choose(context, it) }
    if (ThemeChoice.current == ThemeChoice.Auto) Muted("Ahora mismo en ${if (isDark()) "oscuro" else "claro"}, como tu móvil.", Modifier.padding(top = 0.625.rem))
}

private class Export(val fileName: String, val csv: String, val done: String)

@Composable
private fun DataCard() = SettingsCard("Tus datos") {
    val context = LocalContext.current
    var busy by remember { mutableStateOf("") }
    var ready by remember { mutableStateOf<Export?>(null) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { uri ->
        val export = ready
        ready = null
        if (uri != null) appScope.launch {
            try {
                // Android pudo cerrar la app mientras se elegía la carpeta, y el contenido se perdió
                requireNotNull(export) { "La descarga ya no está en memoria" }
                withContext(Dispatchers.IO) { context.contentResolver.openOutputStream(uri, "wt")!!.use { it.write(export.csv.toByteArray()) } }
                Toasts.success(export.done)
            } catch (e: Exception) {
                logError("No se pudo guardar el archivo", e)
                runCatching { DocumentsContract.deleteDocument(context.contentResolver, uri) }
                Toasts.error("No se pudo guardar el archivo. Inténtalo de nuevo.")
            }
        }
    }
    fun export(what: String, one: String, many: String, block: suspend () -> Pair<Int, String>) {
        busy = what
        appScope.launch {
            try {
                val (count, csv) = block()
                val export = Export("apunta-$what-${LocalDate.now()}.csv", csv, "Descargaste $count ${if (count == 1) one else many}")
                ready = export
                picker.launch(export.fileName)
            } catch (e: Exception) {
                logError("No se pudo preparar la descarga", e)
                Toasts.error("No se pudieron descargar ${if (what == "tareas") "las tareas" else "los gastos"}.")
            } finally {
                busy = ""
            }
        }
    }
    val enabled = busy.isEmpty() && Connectivity.online
    Muted("Descarga tus tareas y tus gastos para abrirlos en Excel o Google Sheets.", Modifier.padding(top = 0.125.rem, bottom = 0.875.rem))
    CardActions {
        AppButton(if (busy == "tareas") "Preparando…" else "Tareas (CSV)", ButtonKind.Secondary, icon = R.drawable.hi_arrow_down_tray, enabled = enabled) {
            export("tareas", "tarea", "tareas") { TodosStore.download().let { it.size to todosCsv(it) } }
        }
        AppButton(if (busy == "gastos") "Preparando…" else "Gastos (CSV)", ButtonKind.Secondary, icon = R.drawable.hi_arrow_down_tray, enabled = enabled) {
            export("gastos", "gasto", "gastos") { allExpenses().let { it.size to expensesCsv(it) } }
        }
    }
    if (!Connectivity.online) Muted("Necesitas conexión para descargar tus datos.", Modifier.padding(top = 0.625.rem))
}

@Composable
private fun Account(createdAt: String?, email: String) {
    val context = LocalContext.current
    var deleting by rememberSaveable { mutableStateOf(false) }
    HorizontalDivider(Modifier.padding(top = 2.rem), color = colors.line)
    Row(Modifier.fillMaxWidth().padding(top = 1.rem), Arrangement.SpaceBetween, Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            createdAt?.let { Muted("Cuenta creada en ${parseInstant(it).local().text("MMMM 'de' yyyy")}") }
            Text("Versión ${BuildConfig.VERSION_NAME}", fontSize = 0.75.remSp, color = colors.gray500)
            AppUpdate.available?.let { LinkText("Descargar la ${it.versionName}", fontSize = 0.875.remSp) { context.downloadUpdate(it) } }
        }
        if (!deleting) LinkText("Eliminar cuenta", fontSize = 0.875.remSp, color = colors.errorInk) { deleting = true }
    }
    if (deleting) DeleteAccount(email) { deleting = false }
}

@Composable
private fun DeleteAccount(email: String, close: () -> Unit) {
    var typed by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val view = remember { BringIntoViewRequester() }
    LaunchedEffect(Unit) { view.bringIntoView() }
    ConfirmPanel(
        "¿Eliminar tu cuenta?",
        "Se borrarán para siempre tus tareas, gastos, exámenes y PDFs, y se desvincularán Telegram y Moodle. No se puede deshacer. " +
            "Si quieres conservar algo, descarga antes tus datos.",
        if (busy) "Eliminando…" else "Eliminar mi cuenta",
        enabled = email.isNotEmpty() && typed.trim().equals(email, ignoreCase = true) && Connectivity.online, busy = busy, onCancel = close,
        onConfirm = {
            busy = true
            appScope.launch {
                try {
                    AuthStore.deleteAccount()
                    Toasts.success("Tu cuenta y tus datos se eliminaron")
                } catch (e: Exception) {
                    logError("No se pudo eliminar la cuenta", e)
                    Toasts.error(if (isNetworkError(e)) "Sin conexión: la cuenta no se eliminó." else functionError(e) ?: "No se pudo eliminar la cuenta. Inténtalo de nuevo más tarde.")
                    busy = false
                }
            }
        },
        Modifier.padding(top = 1.rem).bringIntoViewRequester(view),
    ) {
        Column(Modifier.padding(bottom = 0.875.rem), Arrangement.spacedBy(0.5.rem)) {
            Text("Escribe tu correo para confirmar", fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = colors.gray800)
            AppTextField(
                typed, { typed = it }, "Escribe tu correo para confirmar", Modifier.fillMaxWidth(), email, enabled = !busy,
                keyboard = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Done),
            )
            if (!Connectivity.online) Text("Necesitas conexión para eliminar la cuenta.", fontSize = 0.875.remSp, color = colors.errorInk)
        }
    }
}
