package app.apunta.ui

import android.content.Context
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import app.apunta.R
import app.apunta.data.Category
import app.apunta.data.OFFLINE_QUEUED
import app.apunta.data.OFFLINE_QUEUED_NEW
import app.apunta.data.SaveResult
import app.apunta.data.Status
import app.apunta.data.Todo
import app.apunta.data.TodosStore
import app.apunta.data.appScope
import app.apunta.logic.GroupTone
import app.apunta.logic.TodoGroup
import app.apunta.logic.columns
import app.apunta.logic.endOfDay
import app.apunta.logic.groupByDue
import app.apunta.logic.groupCompleted
import app.apunta.logic.openTodosSummary
import app.apunta.logic.searchTodos
import java.time.LocalDate
import kotlinx.coroutines.launch

/** Valor del filtro de categoría para las tareas que no tienen ninguna. */
const val NO_CATEGORY = "none"

private enum class Tab(val label: String) { Open("Por hacer"), InProgress("En curso"), Done("Hechas") }

private class Empty(val icon: Int, val title: String, val text: String, val action: Pair<String, () -> Unit>? = null)

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun TodosScreen(categoryFilter: String?, clearFilter: () -> Unit) {
    var tab by rememberSaveable { mutableStateOf(Tab.Open) }
    var query by rememberSaveable { mutableStateOf("") }
    // Lista o mes; se recuerda entre visitas
    val prefs = LocalContext.current.getSharedPreferences("ui", Context.MODE_PRIVATE)
    var month by rememberSaveable { mutableStateOf(prefs.getBoolean("todos-month", false)) }
    val actions = rememberTaskActions()
    LaunchedEffect(incoming) {
        when (val request = incoming) {
            is Incoming.Open -> actions.edit(request.todoId)
            is Incoming.New -> actions.create(Draft(request.title, request.description))
            else -> return@LaunchedEffect
        }
        incoming = null
    }
    var assistant by rememberSaveable { mutableStateOf(false) }
    var deletingDone by rememberSaveable { mutableStateOf(false) }
    val now = rememberNow()

    val category = TodosStore.categories.find { it.id == categoryFilter }
    // Si la categoría se borró mientras tanto, se ven todas
    val filter = categoryFilter?.takeIf { it == NO_CATEGORY || category != null }
    val todos = TodosStore.todos.filter { filter == null || it.categoryId == category?.id }
    val open = todos.filter { it.isOpen }
    val inProgress = todos.filter { it.status == Status.InProgress }
    val done = todos.filter { it.isDone }
    val lists = mapOf(Tab.Open to open, Tab.InProgress to inProgress, Tab.Done to done)
    val shown = searchTodos(lists.getValue(tab), query)
    val groups = remember(shown, now, tab) { if (tab == Tab.Done) groupCompleted(shown) else groupByDue(shown, now) }

    val side = Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(horizontal = 0.75.rem)
    val bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    LazyColumn(
        Modifier.fillMaxSize().imePadding(), contentPadding = PaddingValues(top = 1.rem, bottom = 2.rem + bottom),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        item("header") {
            Column(side) {
                Text("Mis tareas", Modifier.semantics { heading() }, fontSize = 2.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.2.em, letterSpacing = (-0.02).em)
                Text(openTodosSummary(open, now), Modifier.padding(top = 0.25.rem), fontSize = 0.875.remSp, color = colors.gray500)
                AppButton("Nueva tarea", ButtonKind.Primary, Modifier.padding(top = 1.rem).fillMaxWidth(), R.drawable.hi_plus) { actions.create(Draft()) }
                AppButton("Asistente IA", ButtonKind.Secondary, Modifier.padding(top = 0.5.rem).fillMaxWidth(), R.drawable.hi_sparkles) { assistant = true }
                QuickAdd(Modifier.padding(top = 1.5.rem), category?.id)
                Segmented(
                    listOf(false, true), month, { if (it) "Mes" else "Lista" }, Modifier.padding(top = 1.rem),
                    leading = { value, ink -> HeroIcon(if (value) R.drawable.hi_calendar_days else R.drawable.hi_list_bullet, ink, 1.rem) },
                ) {
                    month = it
                    prefs.edit().putBoolean("todos-month", it).apply()
                }
                if (!month) Segmented(Tab.entries, tab, { it.label }, Modifier.padding(top = 1.rem), count = { lists.getValue(it).size }) { tab = it }
                if (!month) AppTextField(
                    query, { query = it }, "Buscar tareas", Modifier.padding(top = 1.rem).fillMaxWidth(), "Buscar",
                    fontSize = 0.875.remSp, padding = PaddingValues(0.75.rem, 0.625.rem),
                    keyboard = KeyboardOptions(imeAction = ImeAction.Search),
                    leading = { HeroIcon(R.drawable.hi_magnifying_glass, colors.gray500, 1.rem, Modifier.padding(end = 0.5.rem)) },
                )
                if (filter != null) FilterBar(category, clearFilter)
                Box(Modifier.height(1.rem))
            }
        }

        if (month) {
            item("month") { TaskCalendar(todos, now, actions, side) }
        } else if (TodosStore.loading) {
            item("skeleton") { Column(side.sheet(first = true, last = true)) { Skeleton() } }
        } else if (groups.isEmpty()) {
            item("empty") {
                EmptyState(
                    side.sheet(first = true, last = true),
                    when {
                        query.isNotBlank() -> Empty(R.drawable.hi_magnifying_glass, "Nada coincide con «${query.trim()}»", "Prueba con otra palabra, una materia o una etiqueta.", "Limpiar búsqueda" to { query = "" })
                        filter != null && todos.isEmpty() -> Empty(
                            R.drawable.hi_tag, if (category != null) "No hay tareas en «${category.name}»" else "Todas tus tareas tienen categoría",
                            if (category != null) "Apunta una arriba y se guardará en esta categoría." else "No queda ninguna tarea sin categoría.",
                            "Ver todas las tareas" to clearFilter,
                        )
                        todos.isEmpty() -> Empty(R.drawable.hi_clipboard_document_list, "Aún no tienes tareas", "Apunta la primera en la línea de arriba, o crea una con todos los detalles.", "Crear una tarea" to { actions.create(Draft()) })
                        tab == Tab.InProgress -> Empty(R.drawable.hi_clipboard_document_list, "Nada en curso", "Marca una tarea como «En progreso» al editarla para seguirla aquí.")
                        tab == Tab.Done -> Empty(R.drawable.hi_check_badge, "Todavía no has completado ninguna", "Las tareas que marques como hechas aparecerán aquí.")
                        else -> Empty(R.drawable.hi_check_badge, "Lo tienes todo al día", "No te queda nada pendiente. Apunta lo siguiente cuando llegue.")
                    },
                )
            }
        } else {
            val doneBar = tab == Tab.Done && filter == null
            if (doneBar) item("done-bar") { DoneBar(side.sheet(first = true, last = false), done.size) { deletingDone = true } }
            groups.forEachIndexed { g, group ->
                stickyHeader(group.key) { GroupBand(side.sheet(first = g == 0 && !doneBar, last = false), group) }
                itemsIndexed(group.items, { _, todo -> "${group.key}/${todo.id}" }) { i, todo ->
                    TaskRow(
                        todo, now, TodosStore.unsyncedIds.contains(todo.id), divider = i > 0,
                        modifier = side.animateItem().sheet(first = false, last = g == groups.lastIndex && i == group.items.lastIndex),
                        onToggle = { actions.toggle(todo) }, onEdit = { actions.edit(todo.id) }, onDelete = { actions.delete(todo.id) },
                    )
                }
            }
        }
    }

    if (assistant) AssistantPanel { assistant = false }
    if (deletingDone) ConfirmDialog(
        "¿Eliminar ${done.size} ${if (done.size == 1) "tarea completada" else "tareas completadas"}?",
        "Se borrarán con sus subtareas. No se puede deshacer.", "Eliminar todas", onCancel = { deletingDone = false },
    ) {
        deletingDone = false
        appScope.launch { deleteAll(done) }
    }
}

private suspend fun deleteAll(list: List<Todo>) {
    val results = list.map { TodosStore.delete(it.id) }
    val saved = results.count { it == SaveResult.Saved }
    val failed = results.count { it == SaveResult.Failed }
    if (SaveResult.Queued in results) Toasts.info(OFFLINE_QUEUED)
    else if (saved > 0) Toasts.success("$saved ${if (saved == 1) "tarea eliminada" else "tareas eliminadas"}")
    if (failed > 0) Toasts.error("No se pudieron eliminar $failed")
}

/**
 * La hoja de tareas es una sola tarjeta, pero cada fila es un elemento de la lista (para que solo se dibujen las
 * visibles y la banda del día se quede fija): cada uno pinta su trozo del borde.
 */
@Composable
private fun Modifier.sheet(first: Boolean, last: Boolean): Modifier {
    val line = colors.line
    val radius = 12.dp
    val shape = RoundedCornerShape(
        topStart = if (first) radius else 0.dp, topEnd = if (first) radius else 0.dp,
        bottomStart = if (last) radius else 0.dp, bottomEnd = if (last) radius else 0.dp,
    )
    return clip(shape).background(colors.surface).drawWithContent {
        drawContent()
        val r = radius.toPx()
        val w = 1.dp.toPx()
        // Por el lado que sigue, el marco se sale y el recorte lo esconde
        val top = if (first) w / 2 else -2 * r
        val bottom = if (last) size.height - w / 2 else size.height + 2 * r
        drawRoundRect(line, Offset(w / 2, top), Size(size.width - w, bottom - top), CornerRadius(r), Stroke(w))
    }
}

private val WHEN = listOf("Sin fecha", "Hoy", "Mañana")

/** Apuntar una tarea en una línea. */
@Composable
private fun QuickAdd(modifier: Modifier, categoryId: String?) {
    var title by rememberSaveable { mutableStateOf("") }
    var day by rememberSaveable { mutableStateOf(0) }
    var saving by remember { mutableStateOf(false) }
    var focused by remember { mutableStateOf(false) }
    val add = {
        if (title.isNotBlank() && !saving) {
            saving = true
            appScope.launch {
                val due = if (day == 0) null else endOfDay(LocalDate.now().plusDays(day - 1L))
                val result = TodosStore.create(columns("title" to title.trim(), "due_date" to due, "priority" to "medium", "status" to "pending", "category_id" to categoryId), emptyList())
                saving = false
                if (result != SaveResult.Failed) title = ""
                report(result, "Tarea apuntada", "No se pudo guardar la tarea", OFFLINE_QUEUED_NEW)
            }
        }
    }
    val shape = RoundedCornerShape(12.dp)
    Column(
        modifier.fillMaxWidth().halo(focused, 12.dp).shadow(1.dp, shape).background(colors.surface, shape)
            .border(1.dp, if (focused) colors.accentTint else colors.line, shape).padding(0.375.rem),
        Arrangement.spacedBy(0.5.rem),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            AppTextField(
                title, { title = it.take(200) }, "Apunta una tarea", Modifier.weight(1f).onFocusChanged { focused = it.isFocused },
                "Apunta una tarea", border = false, padding = PaddingValues(0.75.rem, 0.625.rem),
                keyboard = KeyboardOptions(KeyboardCapitalization.Sentences, imeAction = ImeAction.Done), actions = KeyboardActions(onDone = { add() }),
            )
            VerticalDivider(Modifier.height(2.5.rem), color = colors.line)
            SelectField(WHEN[day], WHEN, "Para cuándo", border = false, fontSize = 0.875.remSp, color = colors.gray700, padding = PaddingValues(0.625.rem)) { day = it }
        }
        AppButton(if (saving) "Añadiendo…" else "Añadir", ButtonKind.Secondary, Modifier.fillMaxWidth(), enabled = title.isNotBlank() && !saving, onClick = add)
    }
}

/** Solo se ven las tareas de una categoría; la X vuelve a todas. */
@Composable
private fun FilterBar(category: Category?, onClear: () -> Unit) = Row(
    Modifier.padding(top = 0.75.rem), Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically,
) {
    Text("Mostrando", fontSize = 0.875.remSp, color = colors.gray500)
    val shape = RoundedCornerShape(50)
    Row(
        Modifier.clip(shape).background(colors.surface).border(1.dp, colors.line, shape)
            .clickable(onClickLabel = "Quitar el filtro de categoría", role = Role.Button, onClick = onClear).heightIn(min = 2.5.rem).padding(horizontal = 0.75.rem),
        Arrangement.spacedBy(0.375.rem), Alignment.CenterVertically,
    ) {
        if (category != null) Box(Modifier.size(0.5.rem).background(categoryColor(category.color), CircleShape))
        Text(category?.name ?: "Sin categoría", Modifier.weight(1f, fill = false), fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        HeroIcon(R.drawable.hi_x_mark, colors.gray500, 1.rem)
    }
}

/** La banda del día, fija arriba mientras se ven sus tareas. */
@Composable
private fun GroupBand(modifier: Modifier, group: TodoGroup) {
    val (node, ink) = when (group.tone) {
        GroupTone.Overdue -> colors.errorDeep to colors.errorInk
        GroupTone.Today -> colors.accent to colors.accentInk
        GroupTone.Soon -> colors.gray700 to colors.gray900
        GroupTone.Later, GroupTone.None -> colors.gray400 to colors.gray900
        GroupTone.Done -> colors.successStrong to colors.successInk
    }
    Column(modifier.background(colors.gray50)) {
        HorizontalDivider(color = colors.line)
        Row(Modifier.fillMaxWidth().padding(start = 0.75.rem, end = 0.75.rem, top = 0.5.rem, bottom = 0.5.rem), verticalAlignment = Alignment.CenterVertically) {
            // El punto del día con su anillo; sin fecha, solo el anillo
            Box(Modifier.width(1.5.rem), Alignment.CenterStart) {
                val size = (if (group.tone == GroupTone.Today) 1.rem else 0.75.rem) + 2.dp
                Box(
                    Modifier.size(size).border(1.dp, node, CircleShape).padding(3.dp)
                        .background(if (group.tone == GroupTone.None) Color.Transparent else node, CircleShape),
                )
            }
            Text(group.label, Modifier.alignByBaseline().semantics { heading() }, fontSize = 0.875.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.3.em, color = ink)
            group.sublabel?.let { Text(it, Modifier.alignByBaseline().padding(start = 0.5.rem), fontSize = 0.75.remSp, color = colors.gray500) }
        }
        HorizontalDivider(color = colors.line)
    }
}

@Composable
private fun DoneBar(modifier: Modifier, count: Int, onDelete: () -> Unit) = Row(
    modifier.padding(start = 1.rem, end = 0.25.rem).heightIn(min = 48.dp), Arrangement.SpaceBetween, Alignment.CenterVertically,
) {
    Text("$count ${if (count == 1) "tarea hecha" else "tareas hechas"}", fontSize = 0.875.remSp, color = colors.gray700)
    Row(
        Modifier.clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = onDelete).heightIn(min = 44.dp).padding(horizontal = 0.625.rem),
        Arrangement.spacedBy(0.375.rem), Alignment.CenterVertically,
    ) {
        HeroIcon(R.drawable.hi_trash, colors.errorInk, 1.125.rem)
        Text("Eliminar las completadas", fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = colors.errorInk, maxLines = 1)
    }
}

@Composable
private fun EmptyState(modifier: Modifier, empty: Empty) = Column(
    modifier.padding(1.5.rem, 3.5.rem), horizontalAlignment = Alignment.CenterHorizontally,
) {
    HeroIcon(empty.icon, colors.gray400, 2.5.rem)
    Text(empty.title, Modifier.padding(top = 0.75.rem), fontSize = 1.125.remSp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
    Text(empty.text, Modifier.padding(top = 0.25.rem, bottom = 1.25.rem).widthIn(max = 20.rem), fontSize = 0.875.remSp, color = colors.gray500, textAlign = TextAlign.Center)
    empty.action?.let { (label, run) -> AppButton(label, ButtonKind.Secondary, onClick = run) }
}

@Composable
fun Skeleton() {
    val pulse by rememberInfiniteTransition().animateFloat(1f, 0.45f, infiniteRepeatable(tween(700, easing = LinearEasing), RepeatMode.Reverse))
    val color = colors.surfaceMuted
    for (n in 1..5) Row(
        Modifier.fillMaxWidth().height(3.25.rem).padding(horizontal = 1.rem).alpha(pulse),
        Arrangement.spacedBy(0.75.rem), Alignment.CenterVertically,
    ) {
        Box(Modifier.size(1.375.rem).background(color, CircleShape))
        Box(Modifier.weight(1f)) { Box(Modifier.fillMaxWidth((40 + n * 17 % 40) / 100f).height(0.75.rem).background(color, CircleShape)) }
        Box(Modifier.size(2.rem, 0.75.rem).background(color, CircleShape))
    }
}

@Composable
fun Chip(text: String, fill: Color, ink: Color, radius: Dp = 6.dp) = Text(
    text, Modifier.background(fill, RoundedCornerShape(radius)).padding(0.4.rem, 0.0625.rem),
    color = ink, fontSize = 0.75.remSp, fontWeight = FontWeight.SemiBold, lineHeight = 1.4.em, maxLines = 1,
)
