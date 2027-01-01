package app.apunta.logic

import app.apunta.data.Todo
import app.apunta.data.parseInstant
import java.time.Instant
import java.time.ZonedDateTime

enum class GroupTone { Overdue, Today, Soon, Later, None, Done }

data class TodoGroup(
    val key: String,
    val label: String,
    val sublabel: String?,
    val tone: GroupTone,
    val items: List<Todo>,
)

/** Primero lo que vence antes (sin fecha al final); a igual fecha, más prioridad primero. */
val byDueThenPriority: Comparator<Todo> =
    compareBy<Todo> { it.due ?: Instant.MAX }.thenByDescending { it.priority }

/** La tarea a la que dedicarse ahora: las atrasadas primero y las sin fecha al final. */
fun nextTodo(todos: List<Todo>): Todo? = todos.filter { it.isOpen }.minWithOrNull(byDueThenPriority)

/** Busca en título, descripción, categoría y etiquetas, sin distinguir mayúsculas. */
fun searchTodos(list: List<Todo>, query: String): List<Todo> {
    val q = query.trim()
    if (q.isEmpty()) return list
    fun String?.has() = this?.contains(q, ignoreCase = true) == true
    return list.filter { t -> t.title.has() || t.description.has() || t.category?.name.has() || t.tags.any { it.name.has() } }
}

/** Resumen de una línea: vencidas, para hoy y en los próximos 7 días. */
fun openTodosSummary(open: List<Todo>, now: ZonedDateTime): String {
    val days = open.mapNotNull { it.due }.map { daysBetween(now, it.local(now.zone)) }
    val overdue = days.count { it < 0 }
    val today = days.count { it == 0 }
    val week = days.count { it in 1..7 }
    return listOfNotNull(
        if (overdue > 0) "$overdue ${if (overdue == 1) "vencida" else "vencidas"}" else null,
        if (today > 0) "$today para hoy" else null,
        if (week > 0) "$week en los próximos 7 días" else null,
    ).joinToString(" · ").ifEmpty { if (open.isEmpty()) "Nada pendiente" else "Nada vence esta semana" }
}

/** Las hechas, de la más reciente a la más antigua, en un único grupo. */
fun groupCompleted(list: List<Todo>): List<TodoGroup> =
    if (list.isEmpty()) emptyList()
    else listOf(TodoGroup("done", "Hechas", null, GroupTone.Done, list.sortedByDescending { parseInstant(it.completedAt ?: it.updatedAt) }))

/** Vencidas, hoy, mañana, cada día de esta semana, más adelante y sin fecha. */
fun groupByDue(list: List<Todo>, now: ZonedDateTime): List<TodoGroup> =
    list.sortedWith(byDueThenPriority)
        // Ya van por fecha, así que los grupos salen en orden
        .groupBy { todo ->
            val days = todo.due?.let { daysBetween(now, it.local(now.zone)) }
            when {
                days == null -> NO_DATE
                days < 0 -> -1
                days > 6 -> 7
                else -> days
            }
        }
        .map { (days, items) ->
            val day = now.plusDays(days.toLong().coerceIn(0, 7))
            when (days) {
                NO_DATE -> TodoGroup("none", "Sin fecha", null, GroupTone.None, items)
                -1 -> TodoGroup("overdue", "Vencidas", null, GroupTone.Overdue, items)
                0 -> TodoGroup("today", "Hoy", day.text("EEE d MMM"), GroupTone.Today, items)
                1 -> TodoGroup("tomorrow", "Mañana", day.text("EEE d MMM"), GroupTone.Soon, items)
                7 -> TodoGroup("later", "Más adelante", "desde ${day.text("d MMM")}", GroupTone.Later, items)
                else -> TodoGroup(
                    day.toLocalDate().toString(), day.text("EEEE").capitalized(), day.text("d MMM"),
                    if (days <= 3) GroupTone.Soon else GroupTone.Later, items,
                )
            }
        }

private const val NO_DATE = Int.MAX_VALUE
