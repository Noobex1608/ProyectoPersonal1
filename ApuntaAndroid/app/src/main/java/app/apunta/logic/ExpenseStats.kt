package app.apunta.logic

import app.apunta.data.Expense
import app.apunta.data.ExpenseCategory
import java.time.Duration
import java.time.LocalDate
import java.time.ZonedDateTime
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToInt

enum class PeriodMode(val label: String) { Week("Semana"), Month("Mes") }

/** Una semana (de lunes a domingo) o un mes, a `offset` periodos del actual. `end` ya es del siguiente. */
data class Period(val mode: PeriodMode, val offset: Int, val start: ZonedDateTime, val end: ZonedDateTime, val previousStart: ZonedDateTime) {
    val label: String
        get() {
            if (mode == PeriodMode.Month) return start.text("MMMM 'de' yyyy").capitalized()
            val last = end.minusDays(1)
            return if (start.month == last.month) "${start.dayOfMonth} – ${last.text("d 'de' MMMM")}"
            else "${start.text("d 'de' MMM")} – ${last.text("d 'de' MMM")}"
        }
}

fun periodAt(mode: PeriodMode, offset: Int, now: ZonedDateTime): Period {
    if (mode == PeriodMode.Week) {
        val start = startOfWeek(now).plusWeeks(offset.toLong())
        return Period(mode, offset, start, start.plusWeeks(1), start.minusWeeks(1))
    }
    val start = now.toLocalDate().withDayOfMonth(1).plusMonths(offset.toLong()).atStartOfDay(now.zone)
    return Period(mode, offset, start, start.plusMonths(1), start.minusMonths(1))
}

/** Una sola moneda por ahora, igual que en la web y en el bot: $4.50 */
fun formatMoney(amount: Double): String = String.format(Locale.US, "$%,.2f", amount)

/** «4,50», «4.50» o «$4.5» → 4.5; null si no es un importe válido. */
fun parseAmount(text: String): Double? = text.replace(Regex("[^\\d.,]"), "").replaceFirst(',', '.').toDoubleOrNull()
    ?.takeIf { it > 0 && it < 100_000 }?.let { Math.round(it * 100) / 100.0 }?.takeIf { it > 0 }

fun List<Expense>.between(from: ZonedDateTime, to: ZonedDateTime): List<Expense> {
    val (a, b) = from.toInstant() to to.toInstant()
    return filter { it.at >= a && it.at < b }
}

fun List<Expense>.total() = sumOf { it.amount }

/**
 * «$4.00 más que la semana pasada a estas alturas». El periodo en curso se compara solo hasta el mismo punto: de lunes
 * a miércoles contra de lunes a miércoles. Vacío si en el anterior no hubo gastos.
 */
fun comparison(expenses: List<Expense>, period: Period, now: ZonedDateTime): String {
    val current = period.offset == 0
    val cut = if (current) period.previousStart + Duration.between(period.start, now) else period.start
    val previous = expenses.between(period.previousStart, cut).total()
    if (previous == 0.0) return ""
    val diff = expenses.between(period.start, period.end).total() - previous
    val than = "que ${if (period.mode == PeriodMode.Week) "la semana pasada" else "el mes pasado"}${if (current) " a estas alturas" else ""}"
    return if (abs(diff) < 0.005) "lo mismo $than" else "${formatMoney(abs(diff))} ${if (diff > 0) "más" else "menos"} $than"
}

enum class BudgetState { Ok, Warn, Over }

data class BudgetStatus(val percent: Int, val state: BudgetState, val message: String)

/** Avisa desde el 80 % del presupuesto semanal y al pasarse. */
fun budgetStatus(total: Double, budget: Double, current: Boolean): BudgetStatus {
    val percent = (total / budget * 100).roundToInt()
    val rest = budget - total
    // Medio centavo de margen: 0.1 + 0.2 no llega a ser exactamente 0.3
    val state = if (rest < -0.005) BudgetState.Over else if (percent >= 80) BudgetState.Warn else BudgetState.Ok
    val left = formatMoney(abs(rest))
    return BudgetStatus(
        percent, state,
        when {
            state == BudgetState.Over -> "Te pasaste por $left"
            !current -> "Sobraron $left"
            state == BudgetState.Warn -> "Te quedan $left para el resto de la semana"
            else -> "Te quedan $left"
        },
    )
}

/** `height`: de 0 a 1 respecto al día con más gasto. */
data class DayBar(val date: LocalDate, val amount: Double, val height: Float, val tick: String)

fun dayBars(expenses: List<Expense>, period: Period): List<DayBar> {
    val zone = period.start.zone
    val totals = expenses.groupBy { it.at.local(zone).toLocalDate() }.mapValues { it.value.total() }
    val max = totals.values.maxOrNull() ?: 0.0
    return generateSequence(period.start) { it.plusDays(1) }.takeWhile { it < period.end }.map { day ->
        val amount = totals[day.toLocalDate()] ?: 0.0
        val n = day.dayOfMonth
        DayBar(
            // Un gasto pequeño también se tiene que ver
            day.toLocalDate(), amount, if (amount > 0) (amount / max).toFloat().coerceAtLeast(0.04f) else 0f,
            if (period.mode == PeriodMode.Week) day.text("EEEE").take(2).capitalized() else if (n == 1 || n % 5 == 0) "$n" else "",
        )
    }.toList()
}

/** `percent` del total; `share`, de 0 a 1 respecto a la categoría mayor. */
data class CategoryShare(val category: ExpenseCategory, val amount: Double, val percent: Int, val share: Float)

/** De mayor a menor gasto. */
fun categoryBreakdown(expenses: List<Expense>): List<CategoryShare> {
    val totals = expenses.groupBy { it.category }.mapValues { it.value.total() }.entries.sortedByDescending { it.value }
    return totals.map { (category, amount) ->
        CategoryShare(category, amount, (amount / expenses.total() * 100).roundToInt(), (amount / totals.first().value).toFloat())
    }
}

data class DayGroup(val date: LocalDate, val label: String, val items: List<Expense>)

/** Por día de aquí, conservando el orden en que llegan. */
fun groupByDay(expenses: List<Expense>, now: ZonedDateTime): List<DayGroup> =
    expenses.groupBy { it.at.local(now.zone).toLocalDate() }.map { (date, items) ->
        val day = date.atStartOfDay(now.zone)
        val label = when (daysBetween(day, now)) {
            0 -> "Hoy"
            1 -> "Ayer"
            else -> day.text("EEEE d 'de' MMMM").capitalized()
        }
        DayGroup(date, label, items)
    }

/** Un gasto guardado entero, o borrado (`expense` null), que aún no está en el servidor. */
@kotlinx.serialization.Serializable
data class ExpenseOp(val id: String, val expense: Expense? = null)

/** Solo cuenta el último cambio de cada gasto: siempre se guarda entero. */
fun List<ExpenseOp>.with(op: ExpenseOp) = filter { it.id != op.id } + op

/** Lo del servidor con lo pendiente encima, de más nuevo a más antiguo. */
fun applyExpenseOps(server: List<Expense>, ops: List<ExpenseOp>): List<Expense> {
    val changed = ops.map { it.id }.toSet()
    return (server.filter { it.id !in changed } + ops.mapNotNull { it.expense }).sortedByDescending { it.at }
}
