package app.apunta.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.compose.ui.platform.LocalView
import androidx.compose.runtime.SideEffect
import androidx.core.view.WindowCompat
import app.apunta.R
import app.apunta.data.AiJob
import app.apunta.data.DayAdvice
import app.apunta.data.DayNumbers
import app.apunta.data.Insight
import app.apunta.data.Overload
import app.apunta.data.Priority
import app.apunta.data.Progress
import app.apunta.data.SubtaskIdea
import app.apunta.data.Todo
import app.apunta.data.TodosStore
import app.apunta.data.adviseDay
import app.apunta.data.analyzeProductivity
import app.apunta.data.checkOverload
import app.apunta.data.dayNumbers
import app.apunta.data.progressOf
import app.apunta.data.splitTask
import app.apunta.logic.busyDays
import app.apunta.logic.text
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.launch

private enum class AiTool(val title: String, val hint: String, val icon: Int) {
    Summary("Resumen del día", "Qué toca hoy y por dónde empezar", R.drawable.hi_document_text),
    Subtasks("Dividir en subtareas", "Parte una tarea grande en pasos", R.drawable.hi_queue_list),
    Overload("Detectar sobrecarga", "Días con demasiadas entregas", R.drawable.hi_exclamation_triangle),
    Productivity("Productividad", "Cómo vas en las últimas semanas", R.drawable.hi_chart_bar),
}

/** El asistente que se abre desde «Mis tareas»: el menú y, encima, la herramienta elegida. */
@Composable
fun AssistantPanel(onClose: () -> Unit) {
    var tool by rememberSaveable { mutableStateOf<AiTool?>(null) }
    Dialog({ if (tool != null) tool = null else onClose() }, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        // La ventana del diálogo no hereda el color de los iconos de la barra de estado
        val window = (LocalView.current.parent as DialogWindowProvider).window
        val dark = isDark()
        SideEffect { WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightStatusBars = !dark }
        Column(Modifier.fillMaxSize().background(colors.surface).statusBarsPadding().background(colors.gray50).imePadding()) {
            Row(Modifier.fillMaxWidth().background(colors.surface).padding(1.rem, 0.5.rem), Arrangement.spacedBy(0.75.rem), Alignment.CenterVertically) {
                if (tool != null) IconButton(R.drawable.hi_arrow_left, "Volver a las herramientas", colors.gray500, modifier = Modifier.width(2.25.rem)) { tool = null }
                else Box(Modifier.size(2.rem).background(colors.accentStrong, RoundedCornerShape(8.dp)), Alignment.Center) { HeroIcon(R.drawable.hi_sparkles, Color.White) }
                Text(tool?.title ?: "Asistente IA", Modifier.weight(1f).semantics { heading() }, fontSize = 1.125.remSp, fontWeight = FontWeight.SemiBold)
                IconButton(R.drawable.hi_x_mark, "Cerrar", colors.gray500, onClick = onClose)
            }
            HorizontalDivider(color = colors.line)
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(1.rem).padding(bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding())) {
                when (tool) {
                    null -> Tools { tool = it }
                    AiTool.Summary -> DaySummary()
                    AiTool.Subtasks -> Subtasks()
                    AiTool.Overload -> OverloadCheck()
                    AiTool.Productivity -> Productivity()
                }
            }
        }
    }
}

@Composable
private fun Tools(open: (AiTool) -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    Column(Modifier.background(colors.surface, shape).border(1.dp, colors.line, shape).padding(0.5.rem)) {
        for (tool in AiTool.entries) Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button) { open(tool) }.heightIn(min = 48.dp).padding(0.5.rem, 0.625.rem),
            Arrangement.spacedBy(0.75.rem), Alignment.CenterVertically,
        ) {
            HeroIcon(tool.icon, colors.accentInk)
            Column(Modifier.weight(1f)) {
                Text(tool.title, fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold)
                Text(tool.hint, fontSize = 0.75.remSp, color = colors.gray500)
            }
            HeroIcon(R.drawable.hi_chevron_right, colors.gray400, 1.rem)
        }
    }
}

// ---------- Herramientas ----------

@Composable
private fun DaySummary() = ToolColumn {
    val scope = rememberCoroutineScope()
    val job = remember { AiJob() }
    var result by remember { mutableStateOf<Pair<DayNumbers, DayAdvice>?>(null) }
    val ask = {
        scope.launch {
            job.run("No se pudo generar el resumen") {
                val day = dayNumbers(TodosStore.todos)
                result = day to adviseDay(day)
            }
        }
        Unit
    }
    ToolButton(job, if (result == null) "Generar resumen" else "Generar otra vez", "Generando…", ask)
    result?.let { (day, advice) ->
        DateBadge(day.date)
        Row(Modifier.height(IntrinsicSize.Min), Arrangement.spacedBy(0.75.rem)) {
            Stat("Completadas", day.done.size, colors.successTint, colors.successInk, Modifier.weight(1f))
            Stat("Pendientes", day.pending.size, colors.accentTint, colors.accentInk, Modifier.weight(1f))
            Stat("Atrasadas", day.overdue.size, colors.errorTint, colors.errorInk, Modifier.weight(1f))
        }
        if (advice.highlights.isNotEmpty()) Panel("Logros del día", R.drawable.hi_sparkles) { advice.highlights.forEach { Bullet(it) } }
        if (advice.recommendations.isNotEmpty()) Panel("Recomendaciones", R.drawable.hi_light_bulb) { advice.recommendations.forEach { Bullet(it) } }
        if (advice.motivationalMessage.isNotBlank()) Column(Modifier.fillMaxWidth().background(colors.accentWash, RoundedCornerShape(12.dp)).padding(1.5.rem), Arrangement.spacedBy(0.75.rem)) {
            Text(rich(advice.motivationalMessage), fontSize = 1.125.remSp, fontStyle = FontStyle.Italic, lineHeight = 1.6.em)
            Row(horizontalArrangement = Arrangement.spacedBy(0.5.rem), verticalAlignment = Alignment.CenterVertically) {
                HeroIcon(R.drawable.hi_hand_thumb_up, colors.gray900)
                Text("¡Sigue así!", fontWeight = FontWeight.SemiBold)
            }
        }
    }
    if (result == null && !job.busy) Hint(R.drawable.hi_document_text, "Genera un resumen de tu día con ideas para organizarte y algo de ánimo")
}

@Composable
private fun Subtasks() = ToolColumn {
    val scope = rememberCoroutineScope()
    val job = remember { AiJob() }
    var title by rememberSaveable { mutableStateOf("") }
    var description by rememberSaveable { mutableStateOf("") }
    var steps by remember { mutableStateOf(emptyList<SubtaskIdea>()) }
    val keyboard = LocalSoftwareKeyboardController.current
    val ask = {
        keyboard?.hide()
        if (title.isNotBlank()) scope.launch {
            job.run("No se pudieron generar las subtareas") {
                steps = emptyList()
                steps = splitTask(title.trim(), description.trim())
            }
        }
        Unit
    }
    AppTextField(title, { title = it }, "Título de la tarea", Modifier.fillMaxWidth(), "Título (ej: Preparar presentación)", keyboard = KeyboardOptions(KeyboardCapitalization.Sentences, imeAction = ImeAction.Next))
    AppTextField(
        description, { description = it }, "Descripción", Modifier.fillMaxWidth(), "Descripción opcional para más contexto", fontSize = 0.875.remSp, minLines = 3, singleLine = false,
        keyboard = KeyboardOptions(KeyboardCapitalization.Sentences),
    )
    ToolButton(job, "Generar subtareas", "Generando…", ask, enabled = title.isNotBlank())
    if (steps.isNotEmpty()) Row(verticalAlignment = Alignment.CenterVertically) {
        Text("Subtareas generadas (${steps.size})", Modifier.weight(1f).semantics { heading() }, fontWeight = FontWeight.SemiBold)
        LinkText("Limpiar", fontSize = 0.875.remSp) { steps = emptyList() }
    }
    val shape = RoundedCornerShape(12.dp)
    steps.forEachIndexed { index, step ->
        Row(Modifier.fillMaxWidth().background(colors.surface, shape).border(1.dp, colors.accentTint, shape).padding(1.rem), Arrangement.spacedBy(0.75.rem)) {
            Box(Modifier.size(28.dp).background(colors.accentStrong, CircleShape), Alignment.Center) { Text("${index + 1}", color = Color.White, fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold) }
            Column(Modifier.weight(1f), Arrangement.spacedBy(0.5.rem)) {
                Text(step.title, fontWeight = FontWeight.SemiBold)
                if (step.description.isNotBlank()) Text(rich(step.description), fontSize = 0.875.remSp, lineHeight = 1.6.em, color = colors.gray700)
                if (step.estimatedTime.isNotBlank()) Row(horizontalArrangement = Arrangement.spacedBy(0.375.rem), verticalAlignment = Alignment.CenterVertically) {
                    HeroIcon(R.drawable.hi_clock, colors.gray500, 1.rem)
                    Text(step.estimatedTime, fontSize = 0.875.remSp, color = colors.gray500)
                }
            }
        }
    }
    if (steps.isEmpty() && !job.busy) Hint(R.drawable.hi_queue_list, "Describe una tarea compleja y la IA la dividirá en pasos accionables")
}

@Composable
private fun OverloadCheck() = ToolColumn {
    val scope = rememberCoroutineScope()
    val job = remember { AiJob() }
    var found by remember { mutableStateOf<List<Triple<LocalDate, List<Todo>, Overload>>?>(null) }
    ToolButton(job, "Detectar", "Detectando…", {
        scope.launch {
            job.run("No se pudo analizar tus tareas") {
                found = null
                val days = busyDays(TodosStore.todos)
                // Sin días cargados no hay nada que preguntar
                found = if (days.isEmpty()) emptyList() else checkOverload(days).map { (date, overload) -> Triple(date, days.getValue(date), overload) }
            }
        }
    })
    val list = found
    if (list == null) {
        if (!job.busy) Hint(R.drawable.hi_exclamation_triangle, "Analiza tus tareas para detectar días sobrecargados o conflictos")
    } else if (list.isEmpty()) {
        val shape = RoundedCornerShape(12.dp)
        Column(Modifier.fillMaxWidth().background(colors.successWash, shape).border(1.dp, colors.successTint, shape).padding(1.rem, 2.5.rem), Arrangement.spacedBy(0.5.rem), Alignment.CenterHorizontally) {
            HeroIcon(R.drawable.hi_check_circle, colors.successInk, 3.rem)
            Text("¡Todo bien!", fontSize = 1.5.remSp, fontWeight = FontWeight.Bold)
            Text("No se detectaron conflictos de tiempo en tus tareas", color = colors.gray700, textAlign = TextAlign.Center)
        }
    } else {
        Text(if (list.size == 1) "1 conflicto detectado" else "${list.size} conflictos detectados", Modifier.semantics { heading() }, fontWeight = FontWeight.SemiBold)
        val shape = RoundedCornerShape(12.dp)
        for ((date, todos, overload) in list) Column(Modifier.fillMaxWidth().background(colors.surface, shape).border(1.5.dp, colors.accent, shape).padding(1.rem), Arrangement.spacedBy(0.75.rem)) {
            Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                DateBadge(date)
                Muted("${todos.size} tareas")
            }
            for (todo in todos) Row(horizontalArrangement = Arrangement.spacedBy(0.625.rem), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(8.dp).background(priorityColor(todo.priority), CircleShape))
                Text(todo.title, Modifier.weight(1f), fontWeight = FontWeight.Medium)
                Text(todo.priority.label, fontSize = 0.75.remSp, fontWeight = FontWeight.SemiBold, color = colors.gray500)
            }
            Aside("Motivo del conflicto", overload.reason, R.drawable.hi_exclamation_triangle, colors.accentWash)
            Aside("Sugerencia", overload.suggestion, R.drawable.hi_light_bulb, colors.amberWash)
        }
    }
}

@Composable
private fun Productivity() = ToolColumn {
    val scope = rememberCoroutineScope()
    val job = remember { AiJob() }
    var result by remember { mutableStateOf<Pair<Progress, Insight>?>(null) }
    ToolButton(job, "Analizar", "Analizando…", {
        scope.launch {
            job.run("No se pudo analizar tu productividad") {
                val progress = progressOf(TodosStore.todos)
                result = progress to analyzeProductivity(TodosStore.todos, progress)
            }
        }
    })
    result?.let { (progress, insight) ->
        Row(Modifier.height(IntrinsicSize.Min), Arrangement.spacedBy(0.75.rem)) {
            Stat("Tasa de completado", "${progress.rate} %", colors.line, colors.gray900, Modifier.weight(1f))
            Stat("Días promedio", progress.averageDays?.let { "%.1f".format(it) } ?: "—", colors.line, colors.gray900, Modifier.weight(1f))
        }
        if (insight.mostProductiveTime.isNotBlank()) Panel("Momento más productivo", R.drawable.hi_clock) { Text(rich(insight.mostProductiveTime), color = colors.gray700, lineHeight = 1.6.em) }
        Panel("Tareas por prioridad", R.drawable.hi_chart_bar) {
            val most = progress.byPriority.values.max().coerceAtLeast(1)
            for ((priority, count) in progress.byPriority) Row(Modifier.semantics(mergeDescendants = true) {}, Arrangement.spacedBy(0.75.rem), Alignment.CenterVertically) {
                Text(priority.label, Modifier.width(4.5.rem), fontSize = 0.875.remSp, fontWeight = FontWeight.Medium, color = colors.gray700)
                Bar(count.toFloat() / most, priorityColor(priority), 0.75.rem, Modifier.weight(1f))
                Text("$count", Modifier.widthIn(min = 1.5.rem), fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.End)
            }
        }
        if (insight.suggestions.isNotEmpty()) Panel("Sugerencias", R.drawable.hi_light_bulb) { insight.suggestions.forEach { Bullet(it) } }
    }
    if (result == null && !job.busy) Hint(R.drawable.hi_chart_bar, "Toca «Analizar» para ver cómo vas y qué podrías mejorar")
}

// ---------- Piezas ----------

@Composable
private fun ToolColumn(content: @Composable () -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(1.rem)) { content() }

@Composable
private fun ToolButton(job: AiJob, label: String, busyLabel: String, onClick: () -> Unit, enabled: Boolean = true) {
    AiButton(if (job.busy) busyLabel else label, job.busy, Modifier.fillMaxWidth(), enabled = enabled, onClick = onClick)
    AiNotice(job.error, retry = onClick)
}

@Composable
private fun priorityColor(priority: Priority) = when (priority) {
    Priority.Urgent -> colors.errorDeep
    Priority.High -> colors.primary
    Priority.Medium -> colors.amber
    Priority.Low -> colors.gray400
}

@Composable
private fun DateBadge(date: LocalDate) = Row(
    Modifier.background(colors.accentWash, CircleShape).border(1.dp, colors.accentTint, CircleShape).padding(0.875.rem, 0.375.rem), Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically,
) {
    HeroIcon(R.drawable.hi_calendar_days, colors.accentInk, 1.rem)
    Text(date.atStartOfDay(ZoneId.systemDefault()).text("EEEE d 'de' MMMM"), color = colors.accentInk, fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold)
}

@Composable
private fun Stat(label: String, value: Any, line: Color, ink: Color, modifier: Modifier) {
    val shape = RoundedCornerShape(12.dp)
    Column(
        modifier.fillMaxHeight().background(colors.surface, shape).border(1.dp, line, shape).padding(0.5.rem, 1.rem).semantics(mergeDescendants = true) {},
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("$value", color = ink, fontSize = 2.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.2.em)
        Text(label, fontSize = 0.8125.remSp, color = colors.gray500, textAlign = TextAlign.Center)
    }
}

@Composable
private fun Panel(title: String, icon: Int, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    Column(Modifier.fillMaxWidth().background(colors.surface, shape).border(1.dp, colors.line, shape).padding(1.25.rem), Arrangement.spacedBy(0.625.rem)) {
        Row(horizontalArrangement = Arrangement.spacedBy(0.5.rem), verticalAlignment = Alignment.CenterVertically) {
            HeroIcon(icon, colors.accentInk, 1.125.rem)
            Text(title, Modifier.semantics { heading() }, fontWeight = FontWeight.SemiBold)
        }
        content()
    }
}

@Composable
private fun Aside(title: String, text: String, icon: Int, fill: Color) {
    if (text.isBlank()) return
    Column(Modifier.fillMaxWidth().background(fill, RoundedCornerShape(8.dp)).padding(0.875.rem), Arrangement.spacedBy(0.25.rem)) {
        Row(horizontalArrangement = Arrangement.spacedBy(0.375.rem), verticalAlignment = Alignment.CenterVertically) {
            HeroIcon(icon, colors.gray800, 1.rem)
            Text(title, fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold)
        }
        Text(rich(text), fontSize = 0.875.remSp, lineHeight = 1.6.em, color = colors.gray700)
    }
}

@Composable
private fun Hint(icon: Int, text: String) = Column(Modifier.fillMaxWidth().padding(1.rem, 2.5.rem), Arrangement.spacedBy(1.rem), Alignment.CenterHorizontally) {
    HeroIcon(icon, colors.gray300, 3.5.rem)
    Text(text, color = colors.gray500, textAlign = TextAlign.Center)
}
