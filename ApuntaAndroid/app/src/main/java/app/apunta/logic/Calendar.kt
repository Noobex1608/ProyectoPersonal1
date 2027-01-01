package app.apunta.logic

import app.apunta.data.Todo
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.temporal.TemporalAdjusters

/** Con tantas entregas, un día ya está cargado. */
const val BUSY_DAY = 3

/** Y una semana con tantas, también. */
private const val BUSY_WEEK = 5

data class CalendarDay(val date: LocalDate, val items: List<Todo>)

data class CalendarWeek(val days: List<CalendarDay>) {
    val count = days.sumOf { it.items.size }
    val busy = count >= BUSY_WEEK
}

/** El mes en semanas de lunes a domingo, con las entregas pendientes de cada día. */
fun buildMonth(month: YearMonth, todos: List<Todo>, zone: ZoneId): List<CalendarWeek> {
    val byDay = todos.filter { it.isOpen && it.due != null }.sortedWith(byDueThenPriority).groupBy { it.due!!.local(zone).toLocalDate() }
    val first = month.atDay(1).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
    return generateSequence(first) { it.plusDays(7) }.takeWhile { it <= month.atEndOfMonth() }
        .map { monday -> CalendarWeek((0L..6L).map { n -> monday.plusDays(n).let { CalendarDay(it, byDay[it].orEmpty()) } }) }.toList()
}
