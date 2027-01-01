package app.apunta.logic

import app.apunta.data.Expense
import app.apunta.data.Todo
import app.apunta.data.parseInstant
import java.time.DayOfWeek
import java.time.ZonedDateTime
import java.time.temporal.TemporalAdjusters

data class WeekTasks(
    /** Completadas desde el lunes. */
    val done: Int,
    /** Pendientes que vencen de aquí al domingo. */
    val dueRest: Int,
    val overdue: Int,
    /** Entregas en los próximos 7 días, desde mañana. */
    val upcoming: Int,
)

data class WeekMoney(
    val spent: Double,
    val count: Int,
    val comparison: String,
    val budget: Double?,
    /** null sin presupuesto. */
    val status: BudgetStatus?,
    val top: CategoryShare?,
) {
    val note: String
        get() = listOfNotNull(
            status?.let { "${it.message}." },
            if (comparison.isNotEmpty()) "${comparison.capitalized()}." else if (count == 0) "Aún no has apuntado gastos esta semana." else null,
            top?.let { "Lo que más: ${it.category.label.lowercase()} (${formatMoney(it.amount)})." },
        ).joinToString(" ")
}

data class WeeklySummary(val start: ZonedDateTime, val tasks: WeekTasks, val money: WeekMoney, val headline: String)

fun startOfWeek(now: ZonedDateTime): ZonedDateTime =
    now.toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).atStartOfDay(now.zone)

/** «Tu semana»: tareas y gastos de lunes a domingo, como el resumen que el bot manda el domingo. */
fun buildWeeklySummary(todos: List<Todo>, expenses: List<Expense>, budget: Double?, now: ZonedDateTime): WeeklySummary {
    val start = startOfWeek(now)
    val from = start.toInstant()
    val to = start.plusDays(7).toInstant()
    val instant = now.toInstant()

    val dues = todos.filter { it.isOpen }.mapNotNull { it.due }
    val tasks = WeekTasks(
        done = todos.count { t -> t.isDone && t.completedAt?.let(::parseInstant)?.let { it >= from && it < to } == true },
        dueRest = dues.count { it >= instant && it < to },
        overdue = dues.count { it < instant },
        upcoming = dues.count { daysBetween(now, it.local(now.zone)) in 1..7 },
    )

    val period = periodAt(PeriodMode.Week, 0, now)
    val week = expenses.between(period.start, period.end)
    val money = WeekMoney(
        week.total(), week.size, comparison(expenses, period, now), budget, budget?.let { budgetStatus(week.total(), it, current = true) },
        categoryBreakdown(week).firstOrNull(),
    )
    return WeeklySummary(start, tasks, money, headline(tasks, money))
}

private fun headline(tasks: WeekTasks, money: WeekMoney): String {
    val (done, dueRest, overdue) = tasks
    val over = money.status?.state == BudgetState.Over
    return when {
        overdue > 0 && over -> "Semana apretada: tienes entregas atrasadas y te pasaste del presupuesto."
        overdue > 0 -> "Tienes $overdue ${if (overdue == 1) "entrega atrasada" else "entregas atrasadas"}: empieza por ahí."
        over -> "Vas al día con las tareas, pero te pasaste del presupuesto."
        money.status?.state == BudgetState.Warn ->
            if (dueRest > 0) "Te ${if (dueRest == 1) "queda 1 entrega" else "quedan $dueRest entregas"} esta semana y poco margen de presupuesto."
            else "Sin entregas pendientes esta semana; ojo, que el presupuesto se acaba."
        dueRest > 0 -> "Te ${if (dueRest == 1) "queda 1 entrega" else "quedan $dueRest entregas"} esta semana${if (done > 0) " y ya cerraste $done" else ""}."
        done > 0 -> "Semana al día: cerraste $done ${if (done == 1) "tarea" else "tareas"} y no te queda nada pendiente."
        else -> "Semana tranquila: nada vence hasta el domingo."
    }
}
