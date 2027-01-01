package app.apunta.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import app.apunta.R
import app.apunta.data.AuthStore
import app.apunta.data.ExpensesStore
import app.apunta.data.Priority
import app.apunta.data.Todo
import app.apunta.data.TodosStore
import app.apunta.logic.WeeklySummary
import app.apunta.logic.between
import app.apunta.logic.buildWeeklySummary
import app.apunta.logic.capitalized
import app.apunta.logic.daysBetween
import app.apunta.logic.formatMoney
import app.apunta.logic.local
import app.apunta.logic.nextTodo
import app.apunta.logic.startOfWeek
import app.apunta.logic.text
import java.time.Duration
import java.time.YearMonth
import java.time.ZonedDateTime

private enum class Span(val label: String, val empty: String) {
    Today("Hoy", "No tienes tareas pendientes para hoy"),
    Week("Esta semana", "No tienes tareas pendientes esta semana"),
    Month("Este mes", "No tienes tareas pendientes este mes"),
}

private fun inSpan(todo: Todo, span: Span, now: ZonedDateTime): Boolean {
    val day = todo.due?.local(now.zone)?.toLocalDate() ?: return false
    return todo.isOpen && when (span) {
        Span.Today -> day == now.toLocalDate()
        Span.Week -> startOfWeek(day.atStartOfDay(now.zone)) == startOfWeek(now)
        Span.Month -> YearMonth.from(day) == YearMonth.from(now)
    }
}

// shortcut: dibuja todas las tareas del plazo a la vez, pasar a LazyColumn si alguien junta cientos en un mes
@Composable
fun DashboardScreen(openTasks: () -> Unit, openExpenses: () -> Unit, openStudy: () -> Unit) {
    var span by rememberSaveable { mutableStateOf(Span.Today) }
    val actions = rememberTaskActions()
    val now = rememberNow()

    val todos = TodosStore.todos
    val loading = TodosStore.loading
    val bySpan = Span.entries.associateWith { s -> todos.filter { inSpan(it, s, now) } }
    val overdue = todos.filter { t -> t.isOpen && t.due?.let { it < now.toInstant() } == true }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(1.rem)
            .padding(bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.widthIn(max = 720.dp).fillMaxWidth(), Arrangement.spacedBy(2.rem)) {
            Column {
                Text("Dashboard", Modifier.padding(bottom = 0.5.rem).semantics { heading() }, fontSize = 2.remSp, fontWeight = FontWeight.SemiBold, lineHeight = 1.2.em)
                Row(horizontalArrangement = Arrangement.spacedBy(0.5.rem), verticalAlignment = Alignment.CenterVertically) {
                    Text("Hola, ${AuthStore.profile?.fullName?.ifBlank { null } ?: "Usuario"}", Modifier.weight(1f, fill = false), fontSize = 1.125.remSp, color = colors.gray500, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    HeroIcon(R.drawable.hi_hand_raised, colors.accent, 1.5.rem)
                }
            }
            WeekCard(buildWeeklySummary(todos, ExpensesStore.expenses, AuthStore.profile?.weeklyBudget, now), loading, openTasks, openExpenses)
            NextUp(nextTodo(todos), overdue.size, loading, now, actions, openTasks, openStudy)

            Card {
                Row(Modifier.padding(bottom = 1.rem), Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically) {
                    HeroIcon(R.drawable.hi_calendar_days, colors.accent, 1.5.rem)
                    SectionTitle("Tareas programadas")
                }
                Segmented(Span.entries, span, { it.label }, fontSize = 0.75.remSp, count = { bySpan.getValue(it).size }) { span = it }
                HorizontalDivider(Modifier.padding(vertical = 1.rem), 2.dp, colors.line)
                val shown = bySpan.getValue(span)
                when {
                    loading -> Skeleton()
                    shown.isEmpty() -> Column(Modifier.fillMaxWidth().padding(2.rem), Arrangement.spacedBy(1.rem), Alignment.CenterHorizontally) {
                        HeroIcon(R.drawable.hi_sparkles, colors.accent, 3.rem, Modifier.alpha(0.6f))
                        Text(span.empty, fontSize = 1.125.remSp, color = colors.gray500, textAlign = TextAlign.Center)
                    }
                    else -> TaskCards(shown, now, actions)
                }
            }

            // No salen en «Hoy» ni en la semana: aparte, solo si hay
            if (overdue.isNotEmpty()) Card {
                Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                    SectionTitle("Atrasadas")
                    LinkText("Ver todas →", weight = FontWeight.Medium, onClick = openTasks)
                }
                HorizontalDivider(Modifier.padding(top = 0.5.rem, bottom = 1.rem), 2.dp, colors.line)
                TaskCards(overdue, now, actions)
            }
        }
    }
}

@Composable
private fun Card(content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    Column(Modifier.fillMaxWidth().shadow(1.dp, shape).background(colors.surface, shape).padding(1.25.rem)) { content() }
}

@Composable
private fun SectionTitle(text: String) = Text(text, Modifier.semantics { heading() }, fontSize = 1.5.remSp, fontWeight = FontWeight.SemiBold, lineHeight = 1.2.em)

@Composable
internal fun SmallTitle(text: String, modifier: Modifier = Modifier) = Text(
    text.uppercase(), modifier.semantics { heading(); contentDescription = text }, fontSize = 0.8125.remSp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.05.em, color = colors.gray500,
)

@Composable
private fun WeekCard(summary: WeeklySummary, loading: Boolean, openTasks: () -> Unit, openExpenses: () -> Unit) = Card {
    SectionTitle("Tu semana")
    val last = summary.start.plusDays(6)
    Text(
        "${summary.start.text(if (summary.start.month == last.month) "EEEE d" else "EEEE d 'de' MMMM").capitalized()} – ${last.text("EEEE d 'de' MMMM")}",
        fontSize = 0.875.remSp, color = colors.gray500,
    )
    Text(
        if (loading) "Preparando tu resumen…" else summary.headline, Modifier.padding(top = 0.75.rem, bottom = 1.25.rem).semantics { liveRegion = LiveRegionMode.Polite },
        fontSize = 1.0625.remSp, fontWeight = if (loading) FontWeight.Normal else FontWeight.SemiBold, lineHeight = 1.45.em, color = if (loading) colors.gray500 else colors.gray800,
    )
    HorizontalDivider(color = colors.line)

    Row(Modifier.fillMaxWidth().padding(top = 0.5.rem), verticalAlignment = Alignment.CenterVertically) {
        SmallTitle("Tareas", Modifier.weight(1f))
        LinkText("Ver tareas", fontSize = 0.875.remSp, onClick = openTasks)
    }
    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), Arrangement.spacedBy(1.rem)) {
        Figure("Hechas", summary.tasks.done, Modifier.weight(1f))
        Figure("Quedan esta semana", summary.tasks.dueRest, Modifier.weight(1f))
        Figure("Atrasadas", summary.tasks.overdue, Modifier.weight(1f), if (summary.tasks.overdue > 0) colors.errorDeep else colors.gray900)
    }
    val upcoming = summary.tasks.upcoming
    Note(if (upcoming == 0) "Nada vence en los próximos 7 días." else "$upcoming ${if (upcoming == 1) "entrega" else "entregas"} en los próximos 7 días.")

    HorizontalDivider(Modifier.padding(top = 1.5.rem, bottom = 0.5.rem), color = colors.line)
    val money = summary.money
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        SmallTitle("Gastos", Modifier.weight(1f))
        LinkText("Ver gastos", fontSize = 0.875.remSp, onClick = openExpenses)
    }
    Row(horizontalArrangement = Arrangement.spacedBy(0.5.rem)) {
        Text(formatMoney(money.spent), Modifier.alignByBaseline(), fontSize = 2.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.1.em)
        money.budget?.let { Text("de ${formatMoney(it)}", Modifier.alignByBaseline(), fontSize = 0.9375.remSp, color = colors.gray500) }
    }
    money.status?.let { BudgetMeter(it, 8.dp, Modifier.padding(top = 0.75.rem), colors.successStrong) }
    Note(money.note)
    if (money.budget == null) LinkText("Pon un presupuesto semanal", fontSize = 0.875.remSp, onClick = openExpenses)
}

@Composable
private fun Note(text: String) = Text(text, Modifier.padding(top = 0.875.rem), fontSize = 0.875.remSp, color = colors.gray600)

/** Si una etiqueta ocupa dos líneas, las cifras siguen alineadas abajo. */
@Composable
private fun Figure(label: String, value: Int, modifier: Modifier, ink: Color = colors.gray900) = Column(modifier.fillMaxHeight()) {
    Text(label, Modifier.weight(1f), fontSize = 0.8125.remSp, lineHeight = 1.4.em, color = colors.gray500)
    Text("$value", Modifier.padding(top = 0.125.rem), fontSize = 2.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.1.em, color = ink)
}

/** Lo que hay que hacer ahora, y empezar un Pomodoro con ello. */
@Composable
private fun NextUp(todo: Todo?, overdue: Int, loading: Boolean, now: ZonedDateTime, actions: TaskActions, openTasks: () -> Unit, openStudy: () -> Unit) = Card {
    Row(Modifier.fillMaxWidth().heightIn(min = 2.rem), verticalAlignment = Alignment.CenterVertically) {
        SmallTitle("Lo próximo", Modifier.weight(1f))
        if (overdue > 1) Text(
            "$overdue atrasadas", Modifier.clip(RoundedCornerShape(4.dp)).clickable(role = Role.Button, onClick = openTasks).padding(0.25.rem, 0.5.rem),
            fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = colors.errorInk,
        )
    }
    if (todo == null) {
        Text(if (loading) "Buscando qué toca…" else "No te queda nada pendiente. Apunta lo siguiente cuando llegue.", Modifier.padding(vertical = 0.5.rem), color = colors.gray600)
        if (!loading) AppButton("Nueva tarea", ButtonKind.Secondary, icon = R.drawable.hi_plus) { actions.create(Draft()) }
        return@Card
    }
    Text(todo.title, Modifier.padding(top = 0.25.rem), fontSize = 1.375.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.25.em)
    FlowRow(Modifier.padding(top = 0.375.rem, bottom = 1.125.rem), Arrangement.spacedBy(1.rem), itemVerticalAlignment = Alignment.CenterVertically) {
        val days = todo.due?.let { daysBetween(now, it.local(now.zone)) }
        val (text, ink) = when {
            days == null -> "Sin fecha de entrega" to colors.gray600
            days < 0 -> "Atrasada ${-days} ${if (days == -1) "día" else "días"}" to colors.errorInk
            days == 0 -> "Vence hoy" to colors.amberInk
            days == 1 -> "Vence mañana" to colors.amberInk
            else -> "Vence en $days días" to if (days <= 3) colors.amberInk else colors.gray600
        }
        Text(text, fontSize = 0.9375.remSp, fontWeight = FontWeight.SemiBold, color = ink)
        todo.category?.let {
            Row(horizontalArrangement = Arrangement.spacedBy(0.375.rem), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(0.5.rem).background(categoryColor(it.color), CircleShape))
                Text(it.name, fontSize = 0.9375.remSp, color = colors.gray600)
            }
        }
    }
    StudyButton(todo, openStudy)
    AppButton("Ya la hice", ButtonKind.Secondary, Modifier.padding(top = 0.5.rem).fillMaxWidth(), R.drawable.hi_check, fontSize = 0.9375.remSp, minHeight = 2.75.rem) { actions.toggle(todo) }
}

@Composable
private fun TaskCards(todos: List<Todo>, now: ZonedDateTime, actions: TaskActions) = Column(verticalArrangement = Arrangement.spacedBy(1.rem)) {
    for (todo in todos) key(todo.id) { TaskCard(todo, now, actions) }
}

/** La tarjeta de tarea del dashboard, con más detalle que la fila de la lista. */
@Composable
private fun TaskCard(todo: Todo, now: ZonedDateTime, actions: TaskActions) {
    val shape = RoundedCornerShape(8.dp)
    Row(
        Modifier.fillMaxWidth().background(colors.surface, shape)
            .border(1.dp, if (todo.priority == Priority.Urgent) colors.errorTint else colors.line, shape).clip(shape),
    ) {
        Checkbox(
            todo.isDone, { actions.toggle(todo) }, Modifier.semantics { contentDescription = "Completar «${todo.title}»" },
            colors = CheckboxDefaults.colors(checkedColor = colors.accentStrong, uncheckedColor = colors.gray400),
        )
        Column(Modifier.weight(1f).clickable(onClickLabel = "Editar", role = Role.Button) { actions.edit(todo.id) }.padding(vertical = 0.75.rem), Arrangement.spacedBy(0.5.rem)) {
            Text(todo.title, fontSize = 1.125.remSp, fontWeight = FontWeight.SemiBold, lineHeight = 1.35.em)
            todo.description?.takeIf { it.isNotBlank() }?.let { Text(it, fontSize = 0.875.remSp, color = colors.gray500) }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(0.5.rem), verticalArrangement = Arrangement.spacedBy(0.5.rem), itemVerticalAlignment = Alignment.CenterVertically) {
                todo.category?.let { Pill(it.name, categoryColor(it.color), Color.White, CATEGORY_ICONS.find { o -> o.key == it.icon }?.icon) }
                todo.due?.let { due ->
                    val at = due.local(now.zone)
                    val days = daysBetween(now, at)
                    val (fill, ink) = when {
                        days < 0 -> colors.errorWash to colors.errorInk
                        Duration.between(now, at) <= Duration.ofDays(3) -> colors.amberWash to colors.amberInk
                        else -> colors.line to colors.gray700
                    }
                    val text = when {
                        days == 0 -> "Hoy"
                        days == 1 -> "Mañana"
                        startOfWeek(at) == startOfWeek(now) -> at.text("EEEE")
                        else -> at.text("dd MMM")
                    }
                    Pill(text, fill, ink, R.drawable.hi_calendar)
                }
                when (todo.priority) {
                    Priority.Low -> Pill(todo.priority.label, colors.successWash, colors.successInk)
                    Priority.Medium -> Pill(todo.priority.label, colors.amberWash, colors.amberInk)
                    Priority.High, Priority.Urgent -> Pill(todo.priority.label, colors.errorWash, colors.errorInk)
                }
                if (todo.id in TodosStore.unsyncedIds) Unsynced()
            }
            if (todo.tags.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(0.5.rem), verticalArrangement = Arrangement.spacedBy(0.5.rem)) {
                for (tag in todo.tags) Chip("#${tag.name}", colors.accentWash, colors.accentInk)
            }
            if (todo.subtasks.isNotEmpty()) {
                val done = todo.subtasks.count { it.completed }
                Text("$done/${todo.subtasks.size} subtareas", fontSize = 0.875.remSp, color = colors.gray500)
                Box(Modifier.fillMaxWidth().height(6.dp).background(colors.line, CircleShape)) {
                    Box(Modifier.fillMaxWidth(done.toFloat() / todo.subtasks.size).fillMaxHeight().background(colors.accentStrong, CircleShape))
                }
            }
        }
        IconButton(R.drawable.hi_trash, "Eliminar «${todo.title}»", colors.gray500) { actions.delete(todo.id) }
    }
}

@Composable
private fun Pill(text: String, fill: Color, ink: Color, icon: Int? = null) = Row(
    Modifier.background(fill, CircleShape).padding(0.75.rem, 0.25.rem), Arrangement.spacedBy(0.25.rem), Alignment.CenterVertically,
) {
    icon?.let { HeroIcon(it, ink, 0.875.rem) }
    Text(text, color = ink, fontSize = 0.75.remSp, fontWeight = FontWeight.Medium, lineHeight = 1.4.em, maxLines = 1, overflow = TextOverflow.Ellipsis)
}
