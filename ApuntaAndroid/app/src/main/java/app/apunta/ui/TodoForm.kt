package app.apunta.ui

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.Context
import android.text.format.DateFormat
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import app.apunta.R
import app.apunta.data.AiJob
import app.apunta.data.AppJson
import app.apunta.data.OFFLINE_QUEUED
import app.apunta.data.OFFLINE_QUEUED_NEW
import app.apunta.data.Priority
import app.apunta.data.SaveResult
import app.apunta.data.Status
import app.apunta.data.Tag
import app.apunta.data.Todo
import app.apunta.data.TodosStore
import app.apunta.data.appScope
import app.apunta.data.expandTask
import app.apunta.data.isNetworkError
import app.apunta.data.logError
import app.apunta.data.suggestPriority
import app.apunta.data.suggestTags
import app.apunta.logic.MAX_REMINDERS
import app.apunta.logic.REMINDER_PRESETS
import app.apunta.logic.Reminder
import app.apunta.logic.adding
import app.apunta.logic.columns
import app.apunta.logic.isSilent
import app.apunta.logic.local
import app.apunta.logic.parseReminders
import app.apunta.logic.text
import app.apunta.logic.toJson
import java.time.Duration
import java.time.Instant
import java.time.LocalTime
import java.time.ZonedDateTime
import kotlin.math.roundToInt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private val remindersSaver = Saver<List<Reminder>, String>({ it.toJson().toString() }, { parseReminders(AppJson.parseToJsonElement(it)) })
private val tagsSaver = Saver<List<Tag>, String>({ AppJson.encodeToString(it) }, { AppJson.decodeFromString(it) })
private val dueSaver = Saver<Instant?, String>({ it?.toString().orEmpty() }, { it.ifEmpty { null }?.let(Instant::parse) })

@Composable
fun TodoForm(todo: Todo?, draft: Draft, onClose: () -> Unit) {
    var title by rememberSaveable { mutableStateOf(todo?.title ?: draft.title) }
    var description by rememberSaveable { mutableStateOf(if (todo == null) draft.description else todo.description.orEmpty()) }
    var categoryId by rememberSaveable { mutableStateOf(todo?.categoryId) }
    var priority by rememberSaveable { mutableStateOf(todo?.priority ?: Priority.Medium) }
    var status by rememberSaveable { mutableStateOf(todo?.status ?: Status.Pending) }
    var due by rememberSaveable(stateSaver = dueSaver) { mutableStateOf(if (todo == null) draft.due?.let(Instant::parse) else todo.due) }
    var reminders by rememberSaveable(stateSaver = remindersSaver) { mutableStateOf(parseReminders(todo?.reminders)) }
    var tags by rememberSaveable(stateSaver = tagsSaver) { mutableStateOf(todo?.tags.orEmpty()) }
    var titleMissing by rememberSaveable { mutableStateOf(false) }
    val saving = TodosStore.saving
    val scope = rememberCoroutineScope()
    val expanding = remember { AiJob() }
    val rating = remember { AiJob() }
    val tagging = remember { AiJob() }
    var reason by rememberSaveable { mutableStateOf("") }
    var ideas by rememberSaveable { mutableStateOf(emptyList<String>()) }
    val context = LocalContext.current
    val focus = remember { FocusRequester() }
    val scroll = rememberScrollState()
    if (todo == null) LaunchedEffect(Unit) { focus.requestFocus() }

    fun submit() {
        titleMissing = title.isBlank()
        if (titleMissing) {
            // El botón queda abajo del todo: sin subir, el aviso no se vería
            appScope.launch { scroll.scrollTo(0) }
            focus.requestFocus()
        }
        if (titleMissing || saving) return
        val data = columns(
            "title" to title.trim(), "description" to description.ifBlank { null }, "category_id" to categoryId,
            "priority" to priority, "status" to status, "due_date" to due, "reminders" to reminders.toJson(),
        )
        appScope.launch {
            val result = if (todo == null) TodosStore.create(data, tags) else TodosStore.update(todo.id, data, tags)
            when (result) {
                SaveResult.Saved -> Toasts.success(if (todo == null) "Tarea creada" else "Tarea actualizada")
                SaveResult.Queued -> Toasts.info(if (todo == null) OFFLINE_QUEUED_NEW else OFFLINE_QUEUED)
                SaveResult.Failed -> Toasts.error(if (todo == null) "No se pudo guardar la tarea" else "No se pudo actualizar la tarea")
            }
            if (result != SaveResult.Failed) onClose()
        }
    }

    // Tocar fuera o Atrás no cierra a medio guardar
    Modal(Color(0x80000000), 600.dp, { if (!saving) onClose() }) {
        Column {
            Row(Modifier.fillMaxWidth().padding(start = 1.5.rem, end = 0.625.rem, top = 0.75.rem, bottom = 0.75.rem), verticalAlignment = Alignment.CenterVertically) {
                Text(if (todo == null) "Nueva Tarea" else "Editar Tarea", Modifier.weight(1f).semantics { heading() }, fontSize = 1.5.remSp, fontWeight = FontWeight.SemiBold, lineHeight = 1.2.em, letterSpacing = (-0.01).em)
                IconButton(R.drawable.hi_x_mark, "Cerrar el formulario", colors.gray500, 1.5.rem, onClick = onClose)
            }
            HorizontalDivider(color = colors.line)
            Column(Modifier.verticalScroll(scroll).padding(1.5.rem)) {
                Group("Título *") {
                    FormField(title, { title = it; titleMissing = false }, "Título", "¿Qué necesitas hacer?", Modifier.focusRequester(focus))
                    AiSuggest("Detallar con IA", expanding, title.isNotBlank()) {
                        scope.launch {
                            expanding.run("No se pudo detallar la tarea") {
                                val better = expandTask(title.trim())
                                title = better.title
                                // Lo que ya estaba escrito no se pierde
                                description = listOf(description.trim(), better.description).filter { it.isNotEmpty() }.joinToString("\n\n")
                                ideas = better.suggestedTags.filter { name -> tags.none { it.name.equals(name, ignoreCase = true) } }
                            }
                        }
                    }
                    if (titleMissing) Text("Escribe un título.", Modifier.padding(top = 0.375.rem), fontSize = 0.875.remSp, color = colors.errorInk)
                }
                Group("Descripción") { FormField(description, { description = it }, "Descripción", "Detalles adicionales...", lines = 3) }
                Group("Categoría") {
                    val categories = TodosStore.categories
                    SelectField(categories.find { it.id == categoryId }?.name ?: "Sin categoría", listOf("Sin categoría") + categories.map { it.name }, "Categoría") {
                        categoryId = if (it == 0) null else categories[it - 1].id
                    }
                }
                Group("Prioridad") {
                    SelectField(priority.label, Priority.entries.map { it.label }, "Prioridad") { priority = Priority.entries[it]; reason = "" }
                    AiSuggest("Sugerir prioridad", rating, title.isNotBlank()) {
                        scope.launch {
                            rating.run("No se pudo sugerir la prioridad") {
                                val idea = suggestPriority(title.trim(), due, description)
                                priority = idea.suggested
                                reason = "${idea.reasoning} (${(idea.confidence * 100).roundToInt()} % de confianza)"
                            }
                        }
                    }
                    if (reason.isNotEmpty()) Note(R.drawable.hi_light_bulb, colors.amberWash, colors.amberInk, reason)
                }
                Group("Estado") { SelectField(status.label, Status.entries.map { it.label }, "Estado") { status = Status.entries[it] } }
                Group("Fecha límite") {
                    Row(Modifier.fillMaxWidth().field(false, radius = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            due?.local()?.text("EEE d MMM yyyy, HH:mm") ?: "Sin fecha",
                            Modifier.weight(1f).clickable(onClickLabel = "Elegir la fecha límite", role = Role.Button) {
                                context.pickDateTime(due?.local() ?: ZonedDateTime.now().with(LocalTime.of(23, 59))) { due = it }
                            }.padding(0.75.rem),
                            color = if (due == null) colors.gray500 else colors.gray900,
                        )
                        if (due != null) IconButton(R.drawable.hi_x_mark, "Quitar la fecha límite", colors.gray500, 1.125.rem) { due = null }
                    }
                }
                ReminderPicker(reminders, due) { reminders = it }
                Group("Etiquetas") {
                    TagsField(tags) { tags = it }
                    AiSuggest("Sugerir etiquetas", tagging, title.isNotBlank()) {
                        scope.launch {
                            tagging.run("No se pudieron sugerir etiquetas") {
                                ideas = suggestTags(title.trim(), description, TodosStore.tags.map { it.name }).filter { name -> tags.none { it.name.equals(name, ignoreCase = true) } }
                            }
                        }
                    }
                    if (ideas.isNotEmpty()) TagIdeas(ideas) { name ->
                        scope.launch {
                            addTag(name) { tag ->
                                ideas = ideas - name
                                if (tags.none { it.id == tag.id }) tags = tags + tag
                            }
                        }
                    }
                }

                HorizontalDivider(Modifier.padding(top = 0.5.rem), color = colors.line)
                Row(Modifier.fillMaxWidth().padding(top = 1.5.rem), Arrangement.spacedBy(1.rem, Alignment.End)) {
                    val padding = PaddingValues(1.5.rem, 0.75.rem)
                    AppButton("Cancelar", ButtonKind.Muted, enabled = !saving, fontSize = 1.remSp, padding = padding, onClick = onClose)
                    AppButton(if (saving) "Guardando..." else if (todo == null) "Crear" else "Actualizar", ButtonKind.Primary, enabled = !saving, fontSize = 1.remSp, padding = padding, onClick = ::submit)
                }
            }
        }
    }
}

@Composable
private fun Group(label: String, content: @Composable () -> Unit) = Column(Modifier.padding(bottom = 1.5.rem)) {
    Text(label, Modifier.padding(bottom = 0.5.rem), fontWeight = FontWeight.Medium, color = colors.gray700)
    content()
}

@Composable
private fun FormField(value: String, onChange: (String) -> Unit, label: String, placeholder: String, modifier: Modifier = Modifier, lines: Int = 1) = AppTextField(
    value, onChange, label, modifier.fillMaxWidth(), placeholder, radius = 6.dp, padding = PaddingValues(0.75.rem), minLines = lines, singleLine = lines == 1,
    keyboard = KeyboardOptions(KeyboardCapitalization.Sentences, imeAction = if (lines == 1) ImeAction.Next else ImeAction.Default),
)

/** Día y luego hora, con los selectores del sistema. */
private fun Context.pickDateTime(start: ZonedDateTime, onPick: (Instant) -> Unit) {
    DatePickerDialog(this, { _, year, month, day ->
        TimePickerDialog(this, { _, hour, minute ->
            onPick(ZonedDateTime.of(year, month + 1, day, hour, minute, 0, 0, start.zone).toInstant())
        }, start.hour, start.minute, DateFormat.is24HourFormat(this)).show()
    }, start.year, start.monthValue - 1, start.dayOfMonth).show()
}

private suspend fun addTag(name: String, onAdded: (Tag) -> Unit) = try {
    onAdded(TodosStore.tagNamed(name))
} catch (e: CancellationException) {
    throw e
} catch (e: Exception) {
    logError("No se pudo crear la etiqueta", e)
    Toasts.error(if (isNetworkError(e)) "Sin conexión: solo puedes usar etiquetas que ya existan." else "No se pudo crear la etiqueta")
}

/** Lo que la IA puede rellenar en un campo, debajo de él. */
@Composable
private fun AiSuggest(label: String, job: AiJob, enabled: Boolean, onClick: () -> Unit) {
    AiButton(if (job.busy) "Pensando…" else label, job.busy, Modifier.padding(top = 0.5.rem), enabled = enabled, onClick = onClick)
    AiNotice(job.error, Modifier.padding(top = 0.5.rem), onClick)
}

@Composable
private fun TagIdeas(ideas: List<String>, onPick: (String) -> Unit) {
    val shape = RoundedCornerShape(6.dp)
    FlowRow(
        Modifier.padding(top = 0.75.rem).fillMaxWidth().background(colors.successWash, shape).border(1.dp, colors.successTint, shape).padding(0.75.rem),
        Arrangement.spacedBy(0.5.rem), Arrangement.spacedBy(0.5.rem), itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        Text("Sugeridas:", fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = colors.successInk)
        for (name in ideas) Text(
            "+ $name", Modifier.clip(CircleShape).background(colors.surface).border(1.dp, colors.success, CircleShape).clickable(onClickLabel = "Añadir la etiqueta", role = Role.Button) { onPick(name) }.padding(0.875.rem, 0.5.rem),
            fontSize = 0.875.remSp, fontWeight = FontWeight.Medium, color = colors.successInk,
        )
    }
}

@Composable
private fun TagsField(tags: List<Tag>, onChange: (List<Tag>) -> Unit) {
    var input by rememberSaveable { mutableStateOf("") }
    var focused by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val current = rememberUpdatedState(tags)
    val add = {
        val name = input.trim()
        if (name.isNotEmpty()) scope.launch {
            addTag(name) { tag ->
                if (current.value.none { it.id == tag.id }) onChange(current.value + tag)
                input = ""
            }
        }
    }
    Column(Modifier.fillMaxWidth().field(focused, radius = 6.dp).padding(0.5.rem)) {
        if (tags.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(0.5.rem), verticalArrangement = Arrangement.spacedBy(0.5.rem)) {
            for (tag in tags) Pill(tag.name, "Quitar la etiqueta ${tag.name}") { onChange(tags - tag) }
        }
        AppTextField(
            input, { input = it }, "Agregar etiqueta", Modifier.fillMaxWidth().onFocusChanged { focused = it.isFocused }, "Agregar etiqueta (Enter)",
            border = false, padding = PaddingValues(0.5.rem), keyboard = KeyboardOptions(imeAction = ImeAction.Done), actions = KeyboardActions(onDone = { add() }),
        )
    }
}

/** Una etiqueta o una hora elegida, con su botón de quitar. */
@Composable
private fun Pill(text: String, removeLabel: String, icon: Int? = null, past: Boolean = false, onRemove: () -> Unit) {
    val ink = if (past) colors.gray500 else colors.accentInk
    Row(
        Modifier.background(if (past) colors.surfaceMuted else colors.accentWash, CircleShape).padding(start = 0.75.rem),
        Arrangement.spacedBy(0.375.rem), Alignment.CenterVertically,
    ) {
        icon?.let { HeroIcon(it, ink, 0.875.rem) }
        Text(text, color = ink, fontSize = 0.875.remSp, textDecoration = if (past) TextDecoration.LineThrough else null)
        Row(Modifier.clip(CircleShape).clickable(role = Role.Button, onClick = onRemove).semantics { contentDescription = removeLabel }.padding(0.625.rem)) {
            HeroIcon(R.drawable.hi_x_mark, ink, 0.875.rem)
        }
    }
}

/** «Recordarme»: antes de la fecha límite o a una hora exacta. */
@Composable
private fun ReminderPicker(reminders: List<Reminder>, due: Instant?, onChange: (List<Reminder>) -> Unit) {
    val context = LocalContext.current
    val now = Instant.now()
    val full = reminders.size >= MAX_REMINDERS
    Column(Modifier.padding(bottom = 1.5.rem)) {
        Row(Modifier.padding(bottom = 0.5.rem), Arrangement.spacedBy(0.375.rem), Alignment.CenterVertically) {
            HeroIcon(R.drawable.hi_bell_alert, colors.gray700, 1.125.rem)
            Text("Recordarme", fontWeight = FontWeight.Medium, color = colors.gray700)
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(0.5.rem), verticalArrangement = Arrangement.spacedBy(0.5.rem)) {
            for ((minutes, label) in REMINDER_PRESETS) {
                val reminder = Reminder.Before(minutes)
                val on = reminder in reminders
                val enabled = due != null && (on || !full)
                Row(
                    Modifier.alpha(if (enabled) 1f else 0.45f).clip(CircleShape).background(if (on) colors.accentWash else colors.surface)
                        .border(1.dp, if (on) colors.accent else colors.gray300, CircleShape)
                        .toggleable(on, enabled, Role.Checkbox) { onChange(if (on) reminders - reminder else reminders.adding(reminder)) }
                        .heightIn(min = 2.5.rem).padding(horizontal = 0.75.rem),
                    Arrangement.spacedBy(0.25.rem), Alignment.CenterVertically,
                ) {
                    if (on) HeroIcon(R.drawable.hi_check, colors.accentInk, 0.875.rem)
                    Text(label, fontSize = 0.875.remSp, color = if (on) colors.accentInk else colors.gray700, fontWeight = if (on) FontWeight.Medium else null)
                }
            }
        }
        if (due == null) Help("Pon una fecha límite para que te avise antes de la entrega, o elige una hora exacta.")

        val exact = reminders.filterIsInstance<Reminder.At>().sortedBy { it.time }
        if (exact.isNotEmpty()) FlowRow(Modifier.padding(top = 0.75.rem), Arrangement.spacedBy(0.5.rem), Arrangement.spacedBy(0.5.rem)) {
            for (reminder in exact) {
                val label = reminder.time.local().text("EEE d MMM, HH:mm")
                Pill(label, "Quitar el recordatorio del $label", R.drawable.hi_clock, reminder.isSilent(due, now)) { onChange(reminders - reminder) }
            }
        }
        if (full) Help("Como mucho $MAX_REMINDERS recordatorios por tarea.")
        else Row(
            Modifier.padding(top = 0.25.rem).clip(RoundedCornerShape(4.dp)).clickable(role = Role.Button) {
                // Propone una hora antes de la entrega, o mañana a las 9:00
                val start = due?.minus(Duration.ofHours(1))?.takeIf { it > now }?.local() ?: ZonedDateTime.now().plusDays(1).with(LocalTime.of(9, 0))
                context.pickDateTime(start) {
                    if (it > Instant.now()) onChange(reminders.adding(Reminder.At(it))) else Toasts.error("Esa hora ya pasó: elige una más tarde.")
                }
            }.heightIn(min = 44.dp),
            Arrangement.spacedBy(0.25.rem), Alignment.CenterVertically,
        ) {
            HeroIcon(R.drawable.hi_plus, colors.accentInk, 1.rem)
            Text("A una hora exacta", fontSize = 0.875.remSp, fontWeight = FontWeight.Medium, color = colors.accentInk)
        }

        val silent = reminders.count { it.isSilent(due, now) }
        if (silent > 0) Note(
            R.drawable.hi_exclamation_triangle, colors.amberWash, colors.amberInk,
            (if (silent == 1) "Un recordatorio ya no sonará" else "$silent recordatorios ya no sonarán") + ": su hora ya pasó${if (due == null) " o falta la fecha límite" else ""}.",
        )
        val (canNotify, allow) = rememberNotifications()
        if (reminders.isNotEmpty() && !canNotify) Note(
            R.drawable.hi_information_circle, colors.accentWash, colors.accentInk,
            "Activa las notificaciones en este dispositivo para recibirlos aquí.", "Activar" to allow,
        )
    }
}

@Composable
private fun Help(text: String) = Text(text, Modifier.padding(top = 0.5.rem), fontSize = 0.8125.remSp, color = colors.gray500)

@Composable
private fun Note(icon: Int, fill: Color, ink: Color, text: String, action: Pair<String, () -> Unit>? = null) = Row(
    Modifier.padding(top = 0.75.rem).fillMaxWidth().background(fill, RoundedCornerShape(6.dp)).padding(0.75.rem, 0.625.rem),
    Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically,
) {
    HeroIcon(icon, ink, 1.rem)
    Text(text, Modifier.weight(1f), color = ink, fontSize = 0.8125.remSp)
    action?.let { (label, onClick) -> LinkText(label, weight = FontWeight.Medium, fontSize = 0.875.remSp, onClick = onClick) }
}
