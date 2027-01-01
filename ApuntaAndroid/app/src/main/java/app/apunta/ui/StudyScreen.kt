package app.apunta.ui

import android.text.format.Formatter
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import app.apunta.R
import app.apunta.data.Connectivity
import app.apunta.data.OTHER_TOPIC
import app.apunta.data.SavedMap
import app.apunta.data.StudyStore
import app.apunta.data.Todo
import app.apunta.data.TodosStore
import app.apunta.data.parseInstant
import app.apunta.logic.daysBetween
import app.apunta.logic.local
import app.apunta.logic.text
import java.time.Instant
import java.time.ZonedDateTime
import kotlinx.coroutines.launch

private enum class Pane(val label: String) { Material("Material"), Practice("Práctica") }

private enum class Tool(val label: String) { Explain("Explicación"), Pdf("PDF"), Map("Mapa mental") }

private class DueText(val short: String, val long: String, val tone: ChipTone)

private fun dueText(due: ZonedDateTime?, now: ZonedDateTime): DueText {
    if (due == null) return DueText("Sin fecha", "Sin fecha de entrega", ChipTone.Later)
    val days = daysBetween(now, due)
    return when {
        days < 0 -> DueText("Atrasada", "Atrasada ${-days} ${if (days == -1) "día" else "días"}", ChipTone.Late)
        days == 0 -> DueText("Hoy", "Vence hoy", ChipTone.Soon)
        days == 1 -> DueText("Mañana", "Vence mañana", ChipTone.Soon)
        else -> DueText("En $days días", "Vence en $days días", if (days <= 3) ChipTone.Soon else ChipTone.Later)
    }
}

@Composable
fun StudyScreen() {
    val context = LocalContext.current
    val now = rememberNow()
    val scope = rememberCoroutineScope()
    val scroll = rememberScrollState()
    var pane by rememberSaveable { mutableStateOf(Pane.Material) }
    var tool by rememberSaveable { mutableStateOf(Tool.Explain) }
    val deliveries = TodosStore.todos.filter { it.isOpen }.sortedWith(compareBy<Todo, Instant?>(nullsLast()) { it.due }.thenByDescending { it.priority })
    val selected = deliveries.find { it.id == StudyStore.selected }

    LaunchedEffect(Connectivity.online) { if (Connectivity.online) StudyStore.refresh() }
    LaunchedEffect(deliveries.isEmpty()) { if (StudyStore.selected == null) deliveries.firstOrNull()?.let { StudyStore.select(it.id) } }
    LaunchedEffect(incoming) {
        when (val request = incoming) {
            is Incoming.Pdf -> {
                StudyStore.pick(context, request.uri)
                pane = Pane.Material
                tool = Tool.Pdf
            }
            Incoming.Study -> Unit
            else -> return@LaunchedEffect
        }
        incoming = null
    }
    fun show(next: Pane, with: Tool = tool) {
        pane = next
        tool = with
        scope.launch { scroll.animateScrollTo(0) }
    }

    Column(Modifier.fillMaxSize().imePadding().verticalScroll(scroll).padding(bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding())) {
        Column(Modifier.fillMaxWidth().background(colors.surface).padding(1.rem), Arrangement.spacedBy(0.75.rem)) {
            Column {
                Text("Mesa de estudio", Modifier.semantics { heading() }, fontSize = 1.25.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.2.em)
                FlowRow(Modifier.padding(top = 0.25.rem), Arrangement.spacedBy(0.75.rem), Arrangement.spacedBy(0.25.rem), itemVerticalAlignment = Alignment.CenterVertically) {
                    when {
                        selected != null -> {
                            val due = dueText(selected.due?.local(now.zone), now)
                            Text(selected.title, fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold)
                            selected.category?.let { Muted("·  ${it.name}") }
                            StatusChip(due.long, due.tone)
                        }
                        StudyStore.selected == OTHER_TOPIC -> {
                            Text("Otro tema", fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold)
                            Muted("·  Sin entrega asociada")
                        }
                        else -> Muted("Elige una entrega para empezar")
                    }
                }
            }
            StudyPomodoro(selected?.title)
        }
        HorizontalDivider(color = colors.line)
        Deliveries(deliveries, now)
        HorizontalDivider(color = colors.line)
        Row(Modifier.fillMaxWidth().background(colors.surface).padding(horizontal = 1.rem)) {
            for (option in Pane.entries) PaneTab(option.label, option == pane, option == Pane.Practice && StudyStore.exam != null && StudyStore.result == null) { pane = option }
        }
        HorizontalDivider(color = colors.line)
        Column(Modifier.widthIn(max = 720.dp).align(Alignment.CenterHorizontally).fillMaxWidth().padding(1.rem).padding(bottom = 2.rem)) {
            if (pane == Pane.Practice) Practice { show(Pane.Practice) }
            else {
                Segmented(Tool.entries, tool, { it.label }, Modifier.padding(bottom = 1.25.rem)) { tool = it }
                when (tool) {
                    Tool.Explain -> ExplanationTool({ show(Pane.Practice) }) { show(Pane.Material, Tool.Map) }
                    Tool.Pdf -> PdfTool({ show(Pane.Practice) }) { show(Pane.Material, Tool.Map) }
                    Tool.Map -> MapTool { show(Pane.Material, Tool.Explain) }
                }
            }
        }
    }
}

@Composable
private fun RowScope.PaneTab(label: String, active: Boolean, dot: Boolean, onClick: () -> Unit) {
    val line = if (active) colors.accentStrong else Color.Transparent
    Row(
        Modifier.weight(1f).clickable(role = Role.Tab, onClick = onClick).semantics { this.selected = active }
            .drawBehind { drawRect(line, Offset(0f, size.height - 2.dp.toPx()), Size(size.width, 2.dp.toPx())) }.heightIn(min = 44.dp),
        Arrangement.spacedBy(0.375.rem, Alignment.CenterHorizontally), Alignment.CenterVertically,
    ) {
        Text(label, fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = if (active) colors.accentInk else colors.gray600)
        if (dot) Box(Modifier.size(6.dp).background(colors.accentStrong, CircleShape).semantics { contentDescription = "examen en curso" })
    }
}

@Composable
private fun Deliveries(deliveries: List<Todo>, now: ZonedDateTime) = Column(Modifier.fillMaxWidth().background(colors.surface)) {
    Row(Modifier.fillMaxWidth().padding(1.rem, 0.75.rem), Arrangement.SpaceBetween, Alignment.CenterVertically) {
        SmallTitle("Entregas")
        if (deliveries.isNotEmpty()) Text("${deliveries.size}", fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = colors.accentInk)
    }
    HorizontalDivider(color = colors.line)
    LazyRow(contentPadding = PaddingValues(1.rem, 0.75.rem), horizontalArrangement = Arrangement.spacedBy(0.5.rem)) {
        items(deliveries, { it.id }) { todo ->
            val due = todo.due?.local(now.zone)
            val text = dueText(due, now)
            Delivery(todo.id, Modifier.width(15.rem)) { ink ->
                Text(todo.title, fontWeight = FontWeight.SemiBold, lineHeight = 1.35.em, color = ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Row(Modifier.padding(top = 0.375.rem), Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically) {
                    Text(todo.category?.name ?: due?.text("EEEE d 'de' MMMM") ?: "Sin fecha", Modifier.weight(1f), fontSize = 0.75.remSp, color = colors.gray600, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    StatusChip(text.short, text.tone)
                }
            }
        }
        item("other") {
            Delivery(OTHER_TOPIC, Modifier) {
                Row(Modifier.heightIn(min = 2.5.rem), Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically) {
                    HeroIcon(R.drawable.hi_plus, colors.accentInk, 1.rem)
                    Text("Otro tema", fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = colors.accentInk)
                }
            }
        }
    }
    if (deliveries.isEmpty()) Muted(
        if (TodosStore.loading) "Cargando tus tareas…" else "No tienes entregas pendientes. Estudia cualquier tema con «Otro tema» o apunta una tarea.", Modifier.padding(1.rem, 0.rem).padding(bottom = 1.rem),
    )
}

@Composable
private fun Delivery(id: String, modifier: Modifier, content: @Composable ColumnScope.(Color) -> Unit) {
    val active = StudyStore.selected == id
    val shape = RoundedCornerShape(12.dp)
    Column(
        modifier.clip(shape).background(if (active) colors.accentWash else colors.surface).border(1.dp, if (active) colors.accentTint else colors.line, shape)
            .clickable(role = Role.RadioButton) { StudyStore.select(id) }.semantics { selected = active }.padding(0.75.rem),
    ) { content(if (active) colors.accentInk else colors.gray900) }
}

// ---------- Explicación ----------

@Composable
private fun ExplanationTool(practice: () -> Unit, map: () -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(1.rem)) {
    val job = StudyStore.explaining
    val keyboard = LocalSoftwareKeyboardController.current
    val ask = {
        keyboard?.hide()
        StudyStore.explain()
    }
    Column(verticalArrangement = Arrangement.spacedBy(0.5.rem)) {
        AppTextField(
            StudyStore.topic, { StudyStore.topic = it }, "Tema a explicar", Modifier.fillMaxWidth(), "¿Qué no te queda claro?", padding = PaddingValues(0.75.rem, 0.75.rem),
            keyboard = KeyboardOptions(KeyboardCapitalization.Sentences, imeAction = ImeAction.Go), actions = KeyboardActions(onGo = { ask() }),
        )
        AiButton(if (job.busy) "Explicando…" else "Explicar", job.busy, Modifier.fillMaxWidth(), enabled = StudyStore.topic.isNotBlank(), onClick = ask)
    }
    AiNotice(job.error, retry = ask)
    val content = StudyStore.explanation
    if (job.busy) Waiting("Explicando «${StudyStore.explainedTopic}»")
    else if (content != null) Column {
        ToolHead(StudyStore.explainedTopic, "Borrar") { StudyStore.clearExplanation() }
        Prose(content.explanation)
        if (content.keyPoints.isNotEmpty()) {
            SubHead("Puntos clave")
            Column(verticalArrangement = Arrangement.spacedBy(0.5.rem)) { content.keyPoints.forEach { Bullet(it) } }
        }
        if (content.examples.isNotEmpty()) {
            SubHead("Ejemplos")
            val shape = RoundedCornerShape(8.dp)
            Column(verticalArrangement = Arrangement.spacedBy(0.5.rem)) {
                for (example in content.examples) Text(
                    rich(example), Modifier.fillMaxWidth().background(colors.surface, shape).border(1.dp, colors.line, shape).padding(0.75.rem, 0.625.rem),
                    fontSize = 0.875.remSp, lineHeight = 1.55.em, color = colors.gray700,
                )
            }
        }
        NextSteps("Practicar con esto", { StudyStore.examFromExplanation(); practice() }) { StudyStore.mapFromExplanation(); map() }
    } else if (job.error == null) Muted("Escribe lo que quieras entender, o pulsa «Explicar» para repasar la entrega elegida desde cero.")
}

@Composable
private fun NextSteps(practiceLabel: String, practice: () -> Unit, map: () -> Unit) = FlowRow(Modifier.padding(top = 1.25.rem), Arrangement.spacedBy(0.5.rem), Arrangement.spacedBy(0.5.rem)) {
    // Un examen a medias no se pisa sin querer
    val examOpen = StudyStore.exam != null && StudyStore.result == null
    AppButton(practiceLabel, ButtonKind.Secondary, icon = R.drawable.hi_clipboard_document_check, enabled = !StudyStore.examining.busy && !examOpen, onClick = practice)
    AppButton("Mapa mental", ButtonKind.Ghost, icon = R.drawable.hi_map, enabled = !StudyStore.mapping.busy, onClick = map)
}

@Composable
private fun ToolHead(title: String, action: String, onClick: () -> Unit) = Row(Modifier.fillMaxWidth().padding(bottom = 0.5.rem), Arrangement.spacedBy(1.rem), Alignment.CenterVertically) {
    Text(title, Modifier.weight(1f).semantics { heading() }, fontSize = 1.25.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.3.em)
    LinkText(action, fontSize = 0.875.remSp, onClick = onClick)
}

@Composable
private fun SubHead(text: String) = Text(text, Modifier.padding(top = 1.25.rem, bottom = 0.5.rem).semantics { heading() }, fontWeight = FontWeight.Bold)

/** Lo que se ve mientras la IA escribe. */
@Composable
private fun Waiting(label: String) {
    val pulse by rememberInfiniteTransition().animateFloat(1f, 0.45f, infiniteRepeatable(tween(700, easing = LinearEasing), RepeatMode.Reverse))
    Column(Modifier.fillMaxWidth().padding(top = 0.5.rem).alpha(pulse).semantics { contentDescription = label }, Arrangement.spacedBy(0.625.rem)) {
        for (width in listOf(1f, 1f, 1f, 0.6f)) Box(Modifier.fillMaxWidth(width).height(0.875.rem).background(colors.surfaceMuted, RoundedCornerShape(6.dp)))
    }
}

// ---------- PDF ----------

@Composable
private fun PdfTool(practice: () -> Unit, map: () -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(1.rem)) {
    val analysis = StudyStore.analysis
    if (analysis == null) PdfPicker() else Column {
        var open by rememberSaveable { mutableStateOf(false) }
        ToolHead("Resumen de ${analysis.title}", "Cambiar PDF") { StudyStore.clearPdf() }
        Prose(analysis.summary)
        if (analysis.mainTopics.isNotEmpty()) {
            SubHead("Temas")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(0.375.rem), verticalArrangement = Arrangement.spacedBy(0.375.rem)) {
                for (topic in analysis.mainTopics) Text(
                    topic, Modifier.background(colors.surface, CircleShape).border(1.dp, colors.line, CircleShape).padding(0.625.rem, 0.25.rem), fontSize = 0.875.remSp, color = colors.gray800,
                )
            }
        }
        if (analysis.keyConcepts.isNotEmpty()) {
            SubHead("Conceptos clave")
            for (concept in analysis.keyConcepts) {
                HorizontalDivider(color = colors.line)
                Column(Modifier.padding(vertical = 0.625.rem).semantics(mergeDescendants = true) {}) {
                    Text(concept.term, fontSize = 0.875.remSp, fontWeight = FontWeight.Bold)
                    Text(concept.definition, Modifier.padding(top = 0.125.rem), fontSize = 0.875.remSp, lineHeight = 1.55.em, color = colors.gray700)
                }
            }
            HorizontalDivider(color = colors.line)
        }
        Row(
            Modifier.padding(top = 1.rem).clip(RoundedCornerShape(6.dp)).clickable(onClickLabel = if (open) "Plegar" else "Desplegar", role = Role.Button) { open = !open }.heightIn(min = 44.dp),
            Arrangement.spacedBy(0.25.rem), Alignment.CenterVertically,
        ) {
            HeroIcon(if (open) R.drawable.hi_chevron_down else R.drawable.hi_chevron_right, colors.accentInk, 1.rem)
            Text("Explicación detallada", fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = colors.accentInk)
        }
        if (open) Prose(StudyStore.pdfText)
        NextSteps("Practicar con este PDF", { StudyStore.examFromPdf(); practice() }) { StudyStore.mapFromPdf(); map() }
    }
}

@Composable
private fun PdfPicker() {
    val context = LocalContext.current
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri -> uri?.let { StudyStore.pick(context, it) } }
    val file = StudyStore.pdf
    val busy = StudyStore.reading || StudyStore.analyzing.busy
    val shape = RoundedCornerShape(12.dp)
    Column(verticalArrangement = Arrangement.spacedBy(0.75.rem)) {
        if (file == null) Column(
            Modifier.fillMaxWidth().background(colors.surface, shape).dashedBorder(colors.gray300).padding(1.rem, 1.75.rem), Arrangement.spacedBy(0.5.rem), Alignment.CenterHorizontally,
        ) {
            HeroIcon(R.drawable.hi_document_arrow_up, colors.gray500, 2.rem)
            Text("Abre aquí el PDF de la clase", fontWeight = FontWeight.SemiBold)
            AppButton(if (busy) "Abriendo…" else "Elegir archivo", ButtonKind.Secondary, enabled = !busy) { picker.launch("application/pdf") }
            Text("Solo PDF, hasta 5 MB", fontSize = 0.75.remSp, color = colors.gray600)
        } else {
            Row(Modifier.fillMaxWidth().background(colors.surface, shape).border(1.dp, colors.line, shape).padding(0.875.rem, 0.75.rem), Arrangement.spacedBy(0.75.rem), Alignment.CenterVertically) {
                HeroIcon(R.drawable.hi_document_check, colors.successInk, 1.75.rem)
                Column(Modifier.weight(1f)) {
                    Text(file.name, fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(Formatter.formatShortFileSize(context, file.bytes.size.toLong()), fontSize = 0.75.remSp, color = colors.gray600)
                }
                IconButton(R.drawable.hi_x_mark, "Quitar el PDF", colors.gray600, 1.125.rem, enabled = !busy) { StudyStore.clearPdf() }
            }
            AiButton(if (StudyStore.reading) "Leyendo el PDF…" else if (busy) "Analizando, puede tardar un minuto…" else "Analizar PDF", busy) { StudyStore.analyze(context) }
        }
        StudyStore.pdfProblem?.let { Note(it, Tone.Error) }
        AiNotice(StudyStore.analyzing.error) { StudyStore.analyze(context) }
    }
}

private fun Modifier.dashedBorder(color: Color) = drawBehind {
    val line = 1.5.dp.toPx()
    drawRoundRect(color, cornerRadius = CornerRadius(12.dp.toPx()), style = Stroke(line, pathEffect = PathEffect.dashPathEffect(floatArrayOf(6.dp.toPx(), 4.dp.toPx()))))
}

// ---------- Mapa mental ----------

@Composable
private fun MapTool(explained: () -> Unit) {
    if (StudyStore.map != null || StudyStore.mapping.busy || StudyStore.mapping.error != null) return MindMapViewer(explained)
    var deleting by remember { mutableStateOf<SavedMap?>(null) }
    val scope = rememberCoroutineScope()
    val fromTopic = StudyStore.explanation != null
    val fromPdf = StudyStore.analysis != null
    Column {
        Muted("Convierte tu material en un mapa de conceptos.")
        FlowRow(Modifier.padding(top = 1.rem), Arrangement.spacedBy(0.5.rem), Arrangement.spacedBy(0.5.rem)) {
            AppButton("Desde la explicación", ButtonKind.Secondary, enabled = fromTopic) { StudyStore.mapFromExplanation() }
            AppButton("Desde el PDF", ButtonKind.Secondary, enabled = fromPdf) { StudyStore.mapFromPdf() }
        }
        if (!fromTopic && !fromPdf) Muted("Primero pide una explicación o analiza un PDF.", Modifier.padding(top = 0.75.rem))
        if (StudyStore.savedMaps.isEmpty()) return@Column
        SubHead("Tus mapas guardados")
        val shape = RoundedCornerShape(12.dp)
        Column(Modifier.clip(shape).background(colors.surface).border(1.dp, colors.line, shape)) {
            StudyStore.savedMaps.forEachIndexed { index, map ->
                if (index > 0) HorizontalDivider(color = colors.line)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Row(
                        Modifier.weight(1f).clickable(role = Role.Button) { if (!StudyStore.show(map)) Toasts.error("Este mapa no se puede abrir") }.padding(0.75.rem, 0.625.rem),
                        Arrangement.spacedBy(0.625.rem), Alignment.CenterVertically,
                    ) {
                        HeroIcon(if (map.isPdf) R.drawable.hi_document_text else R.drawable.hi_chat_bubble_left_right, colors.gray600, 1.125.rem)
                        Column {
                            Text(map.title, fontSize = 0.9375.remSp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${if (map.isPdf) "PDF" else "Tema"} · ${parseInstant(map.updatedAt).local().text("d MMM")}", fontSize = 0.8125.remSp, color = colors.gray600)
                        }
                    }
                    IconButton(R.drawable.hi_trash, "Borrar el mapa de «${map.title}»", colors.gray600, 1.125.rem) { deleting = map }
                }
            }
        }
    }
    deleting?.let { map ->
        ConfirmDialog("¿Borrar este mapa?", "Se borra de tus mapas guardados. Podrás crearlo otra vez desde su explicación o su PDF.", "Borrar mapa", map.title, { deleting = null }) {
            deleting = null
            scope.launch { if (StudyStore.deleteMap(map)) Toasts.success("Mapa borrado.") else Toasts.error("No se pudo borrar el mapa. Inténtalo de nuevo.") }
        }
    }
}

// ---------- Práctica ----------

@Composable
private fun Practice(toTop: () -> Unit) {
    val exam = StudyStore.exam
    val result = StudyStore.result
    LaunchedEffect(result) { if (result != null) toTop() }
    AiNotice(StudyStore.examining.error, Modifier.padding(bottom = 1.25.rem))
    when {
        StudyStore.examining.busy -> Column(
            Modifier.fillMaxWidth().padding(1.rem, 3.rem).semantics { liveRegion = LiveRegionMode.Polite }, Arrangement.spacedBy(0.75.rem), Alignment.CenterHorizontally,
        ) {
            Spinner(1.75.rem, colors.accent)
            Muted("Preparando tus preguntas…")
        }
        exam != null && result != null -> ExamReview(exam, result)
        exam != null -> ExamQuestions(exam)
        else -> PracticeHome()
    }
}

@Composable
private fun PracticeHome() = Column {
    val fromTopic = StudyStore.explanation != null
    val fromPdf = StudyStore.analysis != null
    Text("Ponte a prueba", Modifier.semantics { heading() }, fontSize = 1.125.remSp, fontWeight = FontWeight.Bold)
    Text("Un examen de 10 preguntas hecho con tu material. Te lo corrige al momento y guarda la nota.", Modifier.padding(top = 0.375.rem), color = colors.gray600, lineHeight = 1.6.em)
    FlowRow(Modifier.padding(top = 1.25.rem), Arrangement.spacedBy(0.5.rem), Arrangement.spacedBy(0.5.rem)) {
        AiButton("De la explicación", enabled = fromTopic) { StudyStore.examFromExplanation() }
        AiButton("Del PDF", enabled = fromPdf) { StudyStore.examFromPdf() }
    }
    if (!fromTopic && !fromPdf) Muted("Necesitas una explicación o un PDF en la pestaña Material.", Modifier.padding(top = 0.75.rem))
    HorizontalDivider(Modifier.padding(top = 2.rem, bottom = 1.5.rem), color = colors.line)
    Text("Intentos anteriores", Modifier.padding(bottom = 0.5.rem).semantics { heading() }, fontWeight = FontWeight.Bold)
    if (StudyStore.attempts.isEmpty()) Muted("Aún no has hecho exámenes. Tus notas aparecerán aquí.")
    for (attempt in StudyStore.attempts) {
        Row(Modifier.padding(vertical = 0.375.rem), Arrangement.spacedBy(0.75.rem), Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(attempt.exam.topic, fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(parseInstant(attempt.completedAt).local().text("d MMM yyyy, HH:mm"), fontSize = 0.75.remSp, color = colors.gray600)
            }
            StatusChip("${attempt.percentage} %", scoreTone(attempt.percentage))
            LinkText("Revisar", fontSize = 0.875.remSp) { StudyStore.review(attempt) }
        }
        HorizontalDivider(color = colors.line)
    }
}
