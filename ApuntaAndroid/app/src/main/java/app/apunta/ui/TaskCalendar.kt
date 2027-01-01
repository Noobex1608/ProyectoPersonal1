package app.apunta.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import app.apunta.R
import app.apunta.data.Todo
import app.apunta.data.TodosStore
import app.apunta.logic.BUSY_DAY
import app.apunta.logic.CalendarDay
import app.apunta.logic.buildMonth
import app.apunta.logic.capitalized
import app.apunta.logic.text
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZonedDateTime

private val WEEKDAYS = listOf("Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo")

/** Las entregas pendientes del mes: cada día se tiñe según cuántas tiene y, al elegirlo, salen debajo. */
@Composable
fun TaskCalendar(todos: List<Todo>, now: ZonedDateTime, actions: TaskActions, modifier: Modifier) {
    val today = now.toLocalDate()
    var month by rememberSaveable { mutableStateOf(YearMonth.from(today)) }
    var selected by rememberSaveable { mutableStateOf(today) }
    val weeks = remember(month, todos, now.zone) { buildMonth(month, todos, now.zone) }
    val day = weeks.flatMap { it.days }.find { it.date == selected }
    val shift = { by: Long ->
        month = month.plusMonths(by)
        // El primer día con entregas del mes nuevo, o el 1
        selected = buildMonth(month, todos, now.zone).flatMap { it.days }.firstOrNull { YearMonth.from(it.date) == month && it.items.isNotEmpty() }?.date ?: month.atDay(1)
    }

    Box(modifier) {
        val shape = RoundedCornerShape(12.dp)
        Column(Modifier.fillMaxWidth().background(colors.surface, shape).border(1.dp, colors.line, shape).padding(0.75.rem)) {
            Row(Modifier.fillMaxWidth().padding(bottom = 0.75.rem), verticalAlignment = Alignment.CenterVertically) {
                IconButton(R.drawable.hi_chevron_left, "Mes anterior", colors.gray800, 1.125.rem) { shift(-1) }
                Text(
                    month.atDay(1).atStartOfDay(now.zone).text("MMMM 'de' yyyy").capitalized(),
                    Modifier.weight(1f).semantics { heading(); liveRegion = LiveRegionMode.Polite }, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center,
                )
                IconButton(R.drawable.hi_chevron_right, "Mes siguiente", colors.gray800, 1.125.rem) { shift(1) }
                if (month != YearMonth.from(today)) AppButton("Hoy", ButtonKind.Secondary) {
                    month = YearMonth.from(today)
                    selected = today
                }
            }

            Row(Modifier.fillMaxWidth().clearAndSetSemantics {}, Arrangement.spacedBy(0.25.rem)) {
                for (name in WEEKDAYS) Text(
                    name.take(1), Modifier.weight(1f).padding(vertical = 0.25.rem), fontSize = 0.75.remSp, fontWeight = FontWeight.SemiBold, color = colors.gray500, textAlign = TextAlign.Center,
                )
            }
            for (week in weeks) Column(
                Modifier.padding(top = 0.25.rem).then(if (week.busy) Modifier.background(colors.amberWash, RoundedCornerShape(10.dp)).padding(0.25.rem) else Modifier),
            ) {
                if (week.busy) Text(
                    "Semana cargada · ${week.count} entregas", Modifier.padding(start = 0.25.rem, bottom = 0.25.rem),
                    fontSize = 0.75.remSp, fontWeight = FontWeight.SemiBold, color = colors.amberInk,
                )
                Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(0.25.rem)) {
                    for (d in week.days) Day(d, today, d.date == selected, Modifier.weight(1f).alpha(if (YearMonth.from(d.date) == month) 1f else 0.45f)) { selected = d.date }
                }
            }

            Row(Modifier.padding(top = 0.75.rem), Arrangement.spacedBy(0.375.rem), Alignment.CenterVertically) {
                Legend(colors.sandyTint, "2 entregas")
                Legend(colors.accentTint, "$BUSY_DAY o más: día cargado")
            }

            if (day != null) Agenda(day, now, actions)
        }
    }
}

@Composable
private fun Legend(color: Color, text: String) {
    Box(Modifier.size(0.875.rem).background(color, RoundedCornerShape(3.dp)))
    Text(text, Modifier.padding(end = 0.5.rem), fontSize = 0.75.remSp, color = colors.gray600)
}

@Composable
private fun Day(day: CalendarDay, today: LocalDate, isSelected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val shape = RoundedCornerShape(8.dp)
    val count = day.items.size
    val isToday = day.date == today
    val spoken = day.date.atStartOfDay(ZonedDateTime.now().zone).text("EEEE d 'de' MMMM") + (if (isToday) ", hoy" else "") +
        ": " + (if (count == 0) "sin entregas" else deliveries(count))
    Column(
        modifier.heightIn(min = 3.25.rem).clip(shape)
            .background(if (count >= BUSY_DAY) colors.accentTint else if (count == 2) colors.sandyTint else colors.surface)
            .border(if (isSelected) 2.dp else 1.dp, if (isSelected) colors.accent else if (count >= 2) Color.Transparent else colors.line, shape)
            .clickable(onClick = onClick).clearAndSetSemantics { contentDescription = spoken; selected = isSelected; onClick { onClick(); true } }.padding(0.3125.rem),
        Arrangement.spacedBy(0.25.rem), Alignment.CenterHorizontally,
    ) {
        Box(Modifier.size(1.5.rem).background(if (isToday) colors.accentStrong else Color.Transparent, CircleShape), Alignment.Center) {
            Text(
                "${day.date.dayOfMonth}", fontSize = 0.8125.remSp, fontWeight = FontWeight.SemiBold, maxLines = 1,
                color = if (isToday) Color.White else if (day.date < today) colors.gray500 else colors.gray900,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(0.1875.rem)) {
            for (todo in day.items.take(3)) Box(Modifier.size(0.4375.rem).background(categoryColor(todo.category?.color), CircleShape))
        }
    }
}

private fun deliveries(count: Int) = "$count ${if (count == 1) "entrega" else "entregas"}"

@Composable
private fun Agenda(day: CalendarDay, now: ZonedDateTime, actions: TaskActions) {
    HorizontalDivider(Modifier.padding(top = 1.rem), color = colors.line)
    Row(Modifier.fillMaxWidth().padding(top = 1.rem, bottom = 0.5.rem), Arrangement.spacedBy(1.rem), Alignment.CenterVertically) {
        val date = day.date.atStartOfDay(now.zone).text("EEEE d 'de' MMMM").capitalized()
        Text(
            if (day.items.isEmpty()) date else "$date · ${deliveries(day.items.size)}", Modifier.weight(1f).semantics { heading() },
            fontWeight = FontWeight.SemiBold,
        )
        AppButton("Añadir", ButtonKind.Secondary, icon = R.drawable.hi_plus) { actions.create(Draft(due = day.date.atTime(23, 59).atZone(now.zone).toInstant().toString())) }
    }
    if (day.items.isEmpty()) {
        Text("No tienes entregas este día.", Modifier.padding(vertical = 0.75.rem), fontSize = 0.9375.remSp, color = colors.gray600)
        return
    }
    val shape = RoundedCornerShape(10.dp)
    Column(Modifier.clip(shape).border(1.dp, colors.line, shape)) {
        day.items.forEachIndexed { i, todo ->
            key(todo.id) {
                TaskRow(
                    todo, now, todo.id in TodosStore.unsyncedIds, divider = i > 0, modifier = Modifier,
                    onToggle = { actions.toggle(todo) }, onEdit = { actions.edit(todo.id) }, onDelete = { actions.delete(todo.id) },
                )
            }
        }
    }
}
