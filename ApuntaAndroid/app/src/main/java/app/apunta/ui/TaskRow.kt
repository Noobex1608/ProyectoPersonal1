package app.apunta.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import app.apunta.R
import app.apunta.data.Priority
import app.apunta.data.Status
import app.apunta.data.Todo
import app.apunta.data.parseInstant
import app.apunta.logic.daysBetween
import app.apunta.logic.local
import app.apunta.logic.nextReminder
import app.apunta.logic.text
import java.time.ZonedDateTime

@Composable
fun TaskRow(todo: Todo, now: ZonedDateTime, unsynced: Boolean, divider: Boolean, modifier: Modifier, onToggle: () -> Unit, onEdit: () -> Unit, onDelete: () -> Unit) {
    Column(modifier) {
        if (divider) HorizontalDivider(color = colors.line)
        Row(Modifier.height(IntrinsicSize.Min).heightIn(min = 3.25.rem), verticalAlignment = Alignment.CenterVertically) {
            Check(todo, onToggle)
            Column(
                Modifier.weight(1f).fillMaxHeight().clickable(onClickLabel = "Editar", role = Role.Button, onClick = onEdit).padding(vertical = 0.625.rem),
                Arrangement.spacedBy(0.125.rem, Alignment.CenterVertically),
            ) {
                Text(
                    todo.title, fontWeight = FontWeight.Medium, lineHeight = 1.35.em, maxLines = 2, overflow = TextOverflow.Ellipsis,
                    color = if (todo.isDone) colors.gray500 else colors.gray900,
                    textDecoration = if (todo.isDone) TextDecoration.LineThrough else null,
                )
                Meta(todo, now, unsynced)
            }
            Countdown(todo, now)
            Box(
                Modifier.width(2.75.rem).fillMaxHeight().clickable(role = Role.Button, onClick = onDelete)
                    .semantics { contentDescription = "Eliminar «${todo.title}»" },
                Alignment.Center,
            ) { HeroIcon(R.drawable.hi_trash, colors.gray500, 1.125.rem) }
        }
    }
}

/** La casilla es pequeña, pero se toca en todo el alto de la fila. */
@Composable
private fun Check(todo: Todo, onToggle: () -> Unit) {
    val fill by animateColorAsState(if (todo.isDone) colors.successStrong else colors.surface)
    Box(
        Modifier.width(2.75.rem).fillMaxHeight().toggleable(todo.isDone, role = Role.Checkbox) { onToggle() }
            .semantics { contentDescription = if (todo.isDone) "Marcar «${todo.title}» como pendiente" else "Completar «${todo.title}»" },
        Alignment.Center,
    ) {
        Box(
            Modifier.size(1.375.rem).background(fill, CircleShape).border(1.5.dp, if (todo.isDone) colors.successStrong else colors.gray400, CircleShape),
            Alignment.Center,
        ) { if (todo.isDone) HeroIcon(R.drawable.hi_check, Color.White, 0.875.rem) }
    }
}

@Composable
private fun Meta(todo: Todo, now: ZonedDateTime, unsynced: Boolean) {
    val reminder = if (todo.isDone) null else nextReminder(todo.reminders, todo.due, now.toInstant())?.local(now.zone)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(0.75.rem), verticalArrangement = Arrangement.spacedBy(0.25.rem), itemVerticalAlignment = Alignment.CenterVertically) {
        if (todo.status == Status.InProgress) Chip("En curso", colors.surfaceMuted, colors.gray700)
        // Baja y media son lo normal: solo se señala lo que pide atención
        if (!todo.isDone && todo.priority == Priority.High) Chip(todo.priority.label, colors.amberWash, colors.amberInk)
        if (!todo.isDone && todo.priority == Priority.Urgent) Chip(todo.priority.label, colors.errorWash, colors.errorInk)
        todo.category?.let { category ->
            MetaItem(category.name) { Box(Modifier.size(0.5.rem).background(categoryColor(category.color), CircleShape)) }
        }
        if (todo.subtasks.isNotEmpty()) MetaItem("${todo.subtasks.count { it.completed }}/${todo.subtasks.size}", R.drawable.hi_list_bullet)
        reminder?.let { MetaItem(it.text(if (daysBetween(now, it) == 0) "HH:mm" else "d MMM HH:mm"), R.drawable.hi_bell_alert, "Recordatorio: ") }
        if (todo.moodleUid != null) MetaItem("Moodle") {}
        if (unsynced) Unsynced()
    }
}

/** Creado o cambiado sin conexión: todavía no está en la cuenta. */
@Composable
fun Unsynced() = MetaItem("Sin subir", R.drawable.hi_cloud_arrow_up, ink = colors.amberInk, weight = FontWeight.SemiBold)

@Composable
private fun MetaItem(text: String, icon: Int, spoken: String = "", ink: Color = colors.gray500, weight: FontWeight = FontWeight.Normal) =
    MetaItem(text, spoken, ink, weight) { HeroIcon(icon, ink, 0.875.rem) }

@Composable
private fun MetaItem(text: String, spoken: String = "", ink: Color = colors.gray500, weight: FontWeight = FontWeight.Normal, leading: @Composable () -> Unit) =
    Row(Modifier, Arrangement.spacedBy(0.3.rem), Alignment.CenterVertically) {
        leading()
        Text(text, Modifier.semantics { contentDescription = spoken + text }, color = ink, fontWeight = weight, fontSize = 0.75.remSp, lineHeight = 1.4.em, maxLines = 1)
    }

/** La categoría guarda su color como #rrggbb. */
@Composable
fun categoryColor(hex: String?): Color =
    hex?.let { runCatching { Color(android.graphics.Color.parseColor(it)) }.getOrNull() } ?: colors.gray400

/** Cuántos días faltan, en la columna de la derecha. */
@Composable
fun Countdown(todo: Todo, now: ZonedDateTime) {
    val due = todo.due?.local(now.zone)
    Column(Modifier.widthIn(min = 3.rem).padding(start = 0.625.rem), horizontalAlignment = Alignment.End) {
        if (todo.isDone) {
            todo.completedAt?.let { Text(parseInstant(it).local(now.zone).text("d MMM"), color = colors.gray500, fontSize = 0.75.remSp, fontWeight = FontWeight.Medium) }
            return@Column
        }
        if (due == null) return@Column
        val days = daysBetween(now, due)
        val (value, unit) = when {
            days == 0 -> "Hoy" to null
            days < 0 -> "${-days}" to if (days == -1) "día tarde" else "días tarde"
            else -> "$days" to if (days == 1) "día" else "días"
        }
        val ink = when {
            days < 0 -> colors.errorInk
            days == 0 -> colors.amberInk
            days <= 3 -> colors.gray900
            else -> colors.gray500
        }
        Text(
            value, Modifier.semantics { contentDescription = "Entrega: ${due.text("EEEE d 'de' MMMM")}" }, color = ink,
            fontSize = if (days <= 0) 1.5.remSp else 1.25.remSp, fontWeight = if (days > 3) FontWeight.SemiBold else FontWeight.Bold,
            lineHeight = 1.1.em, letterSpacing = (-0.01).em, maxLines = 1,
        )
        unit?.let { Text(it, color = ink, fontSize = 0.75.remSp, fontWeight = FontWeight.Medium, lineHeight = 1.1.em, maxLines = 1) }
    }
}
