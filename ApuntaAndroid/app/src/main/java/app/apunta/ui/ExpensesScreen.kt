package app.apunta.ui

import android.app.DatePickerDialog
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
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
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import app.apunta.R
import app.apunta.data.AuthStore
import app.apunta.data.Connectivity
import app.apunta.data.Expense
import app.apunta.data.ExpenseCategory
import app.apunta.data.ExpensesStore
import app.apunta.data.SaveResult
import app.apunta.data.appScope
import app.apunta.logic.BudgetState
import app.apunta.logic.BudgetStatus
import app.apunta.logic.CategoryShare
import app.apunta.logic.DayBar
import app.apunta.logic.PeriodMode
import app.apunta.logic.between
import app.apunta.logic.budgetStatus
import app.apunta.logic.categoryBreakdown
import app.apunta.logic.columns
import app.apunta.logic.comparison
import app.apunta.logic.dayBars
import app.apunta.logic.formatMoney
import app.apunta.logic.groupByDay
import app.apunta.logic.local
import app.apunta.logic.parseAmount
import app.apunta.logic.periodAt
import app.apunta.logic.text
import app.apunta.logic.total
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.launch

val ExpenseCategory.icon
    get() = when (this) {
        ExpenseCategory.Food -> R.drawable.hi_cake
        ExpenseCategory.Transport -> R.drawable.hi_truck
        ExpenseCategory.University -> R.drawable.hi_academic_cap
        ExpenseCategory.Shopping -> R.drawable.hi_shopping_bag
        ExpenseCategory.Leisure -> R.drawable.hi_film
        ExpenseCategory.Other -> R.drawable.hi_cube
    }

private val ExpenseCategory.color
    get() = when (this) {
        ExpenseCategory.Food -> "#F06543"
        ExpenseCategory.Transport -> "#3D7EA6"
        ExpenseCategory.University -> "#6C63A8"
        ExpenseCategory.Shopping -> "#C2577A"
        ExpenseCategory.Leisure -> "#2A9D8F"
        ExpenseCategory.Other -> "#5F6B73"
    }

/** Valor de `form` para un gasto nuevo; si no, es el id del que se edita. */
private const val NEW = "new"

// shortcut: dibuja todos los gastos del periodo a la vez, pasar a LazyColumn si alguien junta cientos en un mes
@Composable
fun ExpensesScreen() {
    var mode by rememberSaveable { mutableStateOf(PeriodMode.Week) }
    var offset by rememberSaveable { mutableStateOf(0) }
    var filter by rememberSaveable { mutableStateOf<ExpenseCategory?>(null) }
    var form by rememberSaveable { mutableStateOf<String?>(null) }
    // La del último gasto apuntado: suelen venir varios seguidos de lo mismo
    var lastCategory by rememberSaveable { mutableStateOf(ExpenseCategory.Food) }
    var loading by remember { mutableStateOf(true) }
    val now = rememberNow()

    LaunchedEffect(incoming) {
        if (incoming != Incoming.Expense) return@LaunchedEffect
        incoming = null
        form = NEW
    }

    val period = periodAt(mode, offset, now)
    LaunchedEffect(period.previousStart, Connectivity.online) {
        loading = true
        ExpensesStore.need(period.previousStart)
        loading = false
    }
    val go = { nextMode: PeriodMode, nextOffset: Int ->
        mode = nextMode
        offset = nextOffset
        filter = null
    }

    val known = ExpensesStore.knows(period.previousStart)
    val expenses = ExpensesStore.expenses
    val inPeriod = expenses.between(period.start, period.end)
    val total = inPeriod.total()
    val budget = AuthStore.profile?.weeklyBudget

    Column(
        Modifier.fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(1.rem)
            .padding(bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.widthIn(max = 720.dp).fillMaxWidth(), Arrangement.spacedBy(1.rem)) {
            Row(Modifier.fillMaxWidth().padding(bottom = 0.5.rem), Arrangement.spacedBy(1.rem), Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Gastos", Modifier.semantics { heading() }, fontSize = 1.75.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.2.em)
                    Text("Lo que apuntas aquí o en el bot de Telegram", Modifier.padding(top = 0.25.rem), fontSize = 0.875.remSp, color = colors.gray500)
                }
                AppButton("Apuntar gasto", ButtonKind.Primary, icon = R.drawable.hi_plus) { form = NEW }
            }

            Column {
                Segmented(PeriodMode.entries, mode, { it.label }) { if (it != mode) go(it, 0) }
                Row(Modifier.fillMaxWidth().padding(top = 0.5.rem), verticalAlignment = Alignment.CenterVertically) {
                    val unit = if (mode == PeriodMode.Week) "Semana" else "Mes"
                    IconButton(R.drawable.hi_chevron_left, "$unit anterior", colors.gray500) { go(mode, offset - 1) }
                    Text(
                        period.label, Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite },
                        fontSize = 0.9375.remSp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center,
                    )
                    IconButton(R.drawable.hi_chevron_right, "$unit siguiente", colors.gray500, enabled = offset < 0) { go(mode, offset + 1) }
                }
            }

            if (known) Panel {
                Column {
                    val title = if (mode == PeriodMode.Week) (if (offset == 0) "Esta semana" else "Esa semana") else (if (offset == 0) "Este mes" else "Ese mes")
                    Text(title, fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = colors.gray500)
                    Text(formatMoney(total), Modifier.padding(vertical = 0.25.rem), fontSize = 2.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.1.em, letterSpacing = (-0.02).em)
                    val count = "${inPeriod.size} ${if (inPeriod.size == 1) "gasto" else "gastos"}"
                    Text(listOf(count, comparison(expenses, period, now)).filter { it.isNotEmpty() }.joinToString(" · "), fontSize = 0.875.remSp, color = colors.gray600)
                }
                if (mode == PeriodMode.Week && budget != null) Budget(budget, budgetStatus(total, budget, offset == 0))
                if (total > 0) DayChart(dayBars(inPeriod, period), mode, now.toLocalDate())
            }

            if (known && total > 0) Panel {
                Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                    PanelTitle("Por categoría")
                    if (filter != null) LinkText("Ver todas", fontSize = 0.875.remSp) { filter = null }
                }
                Column(Modifier.bleed(0.5.rem), Arrangement.spacedBy(0.25.rem)) {
                    for (share in categoryBreakdown(inPeriod)) ShareRow(share, share.category == filter) { filter = share.category.takeIf { it != filter } }
                }
            }

            val shape = RoundedCornerShape(12.dp)
            Column(Modifier.fillMaxWidth().shadow(1.dp, shape).background(colors.surface, shape).border(1.dp, colors.line, shape).clip(shape)) {
                val shown = inPeriod.filter { filter == null || it.category == filter }
                when {
                    !known && loading && Connectivity.online -> Skeleton()
                    !known -> Blank("Este periodo no está en el teléfono", "Se cargará cuando haya conexión.")
                    shown.isEmpty() && filter != null -> Blank("Nada en ${filter!!.label} en este periodo", null) {
                        AppButton("Ver todas las categorías", ButtonKind.Ghost) { filter = null }
                    }
                    shown.isEmpty() -> Blank(
                        if (offset == 0) "Aún no has apuntado gastos" else "No apuntaste gastos en este periodo",
                        "Apúntalos aquí o escríbele al bot de Telegram «gasté 4,50 en almuerzo». También puedes mandarle la foto del ticket.",
                    )
                    else -> groupByDay(shown, now).forEachIndexed { i, group ->
                        key(group.date) {
                            if (i > 0) HorizontalDivider(color = colors.line)
                            Row(Modifier.fillMaxWidth().padding(1.rem, 0.75.rem, 1.rem, 0.25.rem).semantics(mergeDescendants = true) { heading() }, Arrangement.SpaceBetween) {
                                for (text in listOf(group.label, formatMoney(group.items.total()))) Text(text, fontSize = 0.8125.remSp, fontWeight = FontWeight.SemiBold, color = colors.gray500)
                            }
                            Column(Modifier.padding(bottom = 0.5.rem)) {
                                for (expense in group.items) key(expense.id) { ExpenseRow(expense) { form = expense.id } }
                            }
                        }
                    }
                }
            }

            BudgetForm(budget)
        }
    }

    form?.let { id ->
        val editing = expenses.find { it.id == id }
        // El que se editaba ya no está: se borró en otro sitio
        if (id == NEW || editing != null) key(id) {
            ExpenseForm(editing, lastCategory, now) { category ->
                category?.let { lastCategory = it }
                form = null
            }
        } else form = null
    }
}

@Composable
private fun Panel(content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    Column(
        Modifier.fillMaxWidth().shadow(1.dp, shape).background(colors.surface, shape).border(1.dp, colors.line, shape).padding(1.25.rem), Arrangement.spacedBy(1.rem),
    ) { content() }
}

/** Sobresale por los lados, para que el fondo de la fila elegida no meta su contenido hacia dentro. */
private fun Modifier.bleed(side: Dp) = layout { measurable, constraints ->
    val extra = side.roundToPx()
    val placeable = measurable.measure(constraints.copy(minWidth = constraints.maxWidth + extra * 2, maxWidth = constraints.maxWidth + extra * 2))
    layout(constraints.maxWidth, placeable.height) { placeable.place(-extra, 0) }
}

@Composable
private fun PanelTitle(text: String) = Text(text, Modifier.semantics { heading() }, fontSize = 1.125.remSp, fontWeight = FontWeight.SemiBold)

@Composable
private fun Blank(title: String, text: String?, action: @Composable () -> Unit = {}) =
    Column(Modifier.fillMaxWidth().padding(1.5.rem, 3.rem), Arrangement.spacedBy(0.5.rem), Alignment.CenterHorizontally) {
        HeroIcon(R.drawable.hi_banknotes, colors.gray400, 2.5.rem)
        Text(title, fontSize = 1.125.remSp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
        text?.let { Text(it, fontSize = 0.875.remSp, color = colors.gray500, textAlign = TextAlign.Center) }
        action()
    }

/** Lo gastado del presupuesto: verde, ámbar desde el 80 % y rojo al pasarse. */
@Composable
fun BudgetMeter(status: BudgetStatus, height: Dp, modifier: Modifier = Modifier, ok: Color = colors.success) {
    val part by animateFloatAsState((status.percent / 100f).coerceAtMost(1f))
    val fill = when (status.state) {
        BudgetState.Ok -> ok
        BudgetState.Warn -> colors.amber
        BudgetState.Over -> colors.errorDeep
    }
    Box(
        modifier.fillMaxWidth().height(height).background(colors.surfaceMuted, CircleShape).semantics { contentDescription = "Gastado ${status.percent} % del presupuesto semanal" },
    ) { Box(Modifier.fillMaxWidth(part).fillMaxHeight().background(fill, CircleShape)) }
}

@Composable
private fun Budget(budget: Double, status: BudgetStatus) = Column(verticalArrangement = Arrangement.spacedBy(0.5.rem)) {
    Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) {
        for (text in listOf("Presupuesto ${formatMoney(budget)}", "${status.percent} %")) Text(text, fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = colors.gray700)
    }
    BudgetMeter(status, 0.625.rem)
    val (fill, ink) = when (status.state) {
        BudgetState.Ok -> colors.successWash to colors.successInk
        BudgetState.Warn -> colors.amberWash to colors.amberInk
        BudgetState.Over -> colors.errorWash to colors.errorInk
    }
    Row(Modifier.background(fill, CircleShape).padding(0.625.rem, 0.25.rem), Arrangement.spacedBy(0.375.rem), Alignment.CenterVertically) {
        HeroIcon(if (status.state == BudgetState.Ok) R.drawable.hi_check_circle else R.drawable.hi_exclamation_triangle, ink, 1.rem)
        Text(status.message, fontSize = 0.8125.remSp, fontWeight = FontWeight.SemiBold, color = ink)
    }
}

@Composable
private fun DayChart(days: List<DayBar>, mode: PeriodMode, today: LocalDate) = Column {
    Text(
        "POR DÍA", Modifier.padding(bottom = 0.75.rem).semantics { contentDescription = "Por día" },
        fontSize = 0.75.remSp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.04.em, color = colors.gray500,
    )
    val radius = if (mode == PeriodMode.Week) 4.dp else 2.dp
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(if (mode == PeriodMode.Week) 0.5.rem else 2.dp)) {
        for (day in days) {
            val isToday = day.date == today
            val spoken = "${day.date.atStartOfDay(ZoneId.systemDefault()).text("EEEE d 'de' MMMM")}: ${formatMoney(day.amount)}"
            Column(Modifier.weight(1f).clearAndSetSemantics { contentDescription = spoken }, horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.fillMaxWidth().height(6.625.rem), Alignment.BottomCenter) {
                    val part by animateFloatAsState(day.height)
                    Box(Modifier.fillMaxWidth().fillMaxHeight(part).background(if (isToday) colors.accent else colors.accentTint, RoundedCornerShape(topStart = radius, topEnd = radius)))
                }
                HorizontalDivider(color = colors.line)
                // En el mes el número es más ancho que su barra: se deja salir por los lados
                Text(
                    day.tick.ifEmpty { " " }, Modifier.padding(top = 0.375.rem).wrapContentWidth(unbounded = true), fontSize = 0.75.remSp, softWrap = false,
                    fontWeight = if (isToday) FontWeight.Bold else FontWeight.Medium,
                    color = if (isToday) colors.accentInk else if (day.date > today) colors.gray400 else colors.gray500,
                )
            }
        }
    }
}

@Composable
private fun ShareRow(share: CategoryShare, isSelected: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(10.dp)
    Row(
        Modifier.fillMaxWidth().clip(shape).background(if (isSelected) colors.accentWash else Color.Transparent).border(1.dp, if (isSelected) colors.accentTint else Color.Transparent, shape)
            .toggleable(isSelected, role = Role.Button) { onClick() }.padding(0.5.rem),
        Arrangement.spacedBy(0.875.rem), Alignment.CenterVertically,
    ) {
        IconTile(share.category.icon, share.category.color, 2.5.rem)
        Column(Modifier.weight(1f), Arrangement.spacedBy(0.375.rem)) {
            Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) {
                Text(share.category.label, fontWeight = FontWeight.SemiBold)
                Text(formatMoney(share.amount), fontWeight = FontWeight.Bold)
            }
            Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(0.75.rem), Alignment.CenterVertically) {
                val part by animateFloatAsState(share.share)
                Box(Modifier.weight(1f).height(0.375.rem).background(colors.surfaceMuted, CircleShape)) {
                    Box(Modifier.fillMaxWidth(part).fillMaxHeight().background(colors.accent, CircleShape))
                }
                Text("${share.percent} %", fontSize = 0.8125.remSp, color = colors.gray500)
            }
        }
    }
}

/** Se toca para editarlo; borrar está dentro. */
@Composable
private fun ExpenseRow(expense: Expense, onEdit: () -> Unit) = Row(
    Modifier.fillMaxWidth().clickable(onClickLabel = "Editar", role = Role.Button, onClick = onEdit).padding(1.rem, 0.5.rem),
    Arrangement.spacedBy(0.875.rem), Alignment.CenterVertically,
) {
    IconTile(expense.category.icon, expense.category.color, 2.5.rem)
    Column(Modifier.weight(1f), Arrangement.spacedBy(0.125.rem)) {
        Text(expense.name, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(0.375.rem), itemVerticalAlignment = Alignment.CenterVertically) {
            Text(expense.category.label, fontSize = 0.8125.remSp, color = colors.gray500)
            if (expense.source == "telegram") Chip("Telegram", colors.surfaceMuted, colors.gray700)
            if (expense.id in ExpensesStore.unsyncedIds) Unsynced()
        }
    }
    Text(formatMoney(expense.amount), fontWeight = FontWeight.Bold)
}

@Composable
private fun MoneyField(value: String, onChange: (String) -> Unit, label: String, placeholder: String, error: String?, modifier: Modifier = Modifier, fontSize: TextUnit = 1.remSp, weight: FontWeight? = null, onDone: () -> Unit) =
    Column(modifier, Arrangement.spacedBy(0.5.rem)) {
        AppTextField(
            value, onChange, label, Modifier.fillMaxWidth(), placeholder, fontSize = fontSize, weight = weight, padding = PaddingValues(0.75.rem, 0.8125.rem),
            keyboard = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done), actions = KeyboardActions(onDone = { onDone() }),
            leading = { Text("$", Modifier.padding(end = 0.25.rem), fontSize = fontSize, fontWeight = FontWeight.SemiBold, color = colors.gray500) },
        )
        error?.let { Text(it, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, fontSize = 0.8125.remSp, color = colors.errorInk) }
    }

private fun plain(amount: Double) = String.format(Locale.US, "%.2f", amount)

@Composable
private fun BudgetForm(budget: Double?) = Panel {
    var text by rememberSaveable(budget) { mutableStateOf(budget?.let(::plain).orEmpty()) }
    var error by rememberSaveable(budget) { mutableStateOf<String?>(null) }
    var saving by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    fun save(amount: Double?) {
        focus.clearFocus()
        saving = true
        appScope.launch {
            val result = AuthStore.updateProfile(columns("weekly_budget" to amount))
            saving = false
            if (amount == null) report(result, "Presupuesto quitado", "No se pudo quitar el presupuesto.")
            else report(result, "Presupuesto semanal: ${formatMoney(amount)}", "No se pudo guardar el presupuesto.")
        }
    }
    val amount = parseAmount(text)
    val changed = text.isNotBlank() && amount != budget
    val submit = {
        if (amount == null) error = "Escribe un importe mayor que 0" else if (changed && !saving) save(amount)
    }

    PanelTitle("Presupuesto semanal")
    Text(
        "De lunes a domingo. El bot de Telegram te avisa al llegar al 80 % y el domingo por la noche te manda el resumen de la semana.",
        fontSize = 0.875.remSp, color = colors.gray500,
    )
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(0.5.rem)) {
        MoneyField(text, { text = it; error = null }, "Presupuesto semanal", "Sin presupuesto", error, Modifier.weight(1f), onDone = submit)
        AppButton("Guardar", ButtonKind.Secondary, enabled = changed && !saving, minHeight = 3.rem, onClick = submit)
    }
    if (budget != null) LinkText("Quitar presupuesto", fontSize = 0.875.remSp) { if (!saving) save(null) }
}

/** `onClose` recibe la categoría si se guardó. */
@Composable
private fun ExpenseForm(editing: Expense?, category: ExpenseCategory, now: ZonedDateTime, onClose: (ExpenseCategory?) -> Unit) {
    val editedDay = editing?.at?.local(now.zone)?.toLocalDate()
    var amountText by rememberSaveable { mutableStateOf(editing?.let { plain(it.amount) }.orEmpty()) }
    var description by rememberSaveable { mutableStateOf(editing?.description.orEmpty()) }
    var chosen by rememberSaveable { mutableStateOf(editing?.category ?: category) }
    // null: hoy, aunque el formulario siga abierto al pasar la medianoche
    var day by rememberSaveable { mutableStateOf(editedDay) }
    var error by rememberSaveable { mutableStateOf<String?>(null) }
    var deleting by rememberSaveable { mutableStateOf(false) }
    val saving = ExpensesStore.saving
    val context = LocalContext.current
    val focus = remember { FocusRequester() }
    if (editing == null) LaunchedEffect(Unit) { focus.requestFocus() }

    fun submit() {
        val amount = parseAmount(amountText)
        if (amount == null) {
            error = "Escribe un importe mayor que 0, por ejemplo 4.50"
            focus.requestFocus()
            return
        }
        if (saving) return
        // Hoy guarda la hora real; otro día, el mediodía. Al editar sin cambiar el día se conserva la hora
        val picked = day
        val at = when {
            editing != null && picked == editedDay -> editing.spentAt
            picked == null || picked == LocalDate.now() -> Instant.now().toString()
            else -> picked.atTime(12, 0).atZone(now.zone).toInstant().toString()
        }
        val expense = Expense(editing?.id ?: UUID.randomUUID().toString(), amount, chosen, description.trim().ifEmpty { null }, at, editing?.source ?: "app")
        appScope.launch {
            val result = ExpensesStore.save(expense)
            report(result, if (editing != null) "Gasto actualizado" else "Apuntado: ${formatMoney(amount)}", "No se pudo guardar el gasto. Inténtalo de nuevo.")
            if (result != SaveResult.Failed) onClose(chosen)
        }
    }

    Modal(Color(0x80000000), 480.dp, { if (!saving) onClose(null) }) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(1.25.rem), Arrangement.spacedBy(1.rem)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) { PanelTitle(if (editing != null) "Editar gasto" else "Apuntar gasto") }
                IconButton(R.drawable.hi_x_mark, "Cerrar", colors.gray500) { onClose(null) }
            }
            Labeled("Importe") { MoneyField(amountText, { amountText = it; error = null }, "Importe", "0.00", error, Modifier.focusRequester(focus), 1.25.remSp, FontWeight.Bold, ::submit) }
            Labeled("En qué") {
                AppTextField(
                    description, { description = it.take(80) }, "En qué", Modifier.fillMaxWidth(), "Almuerzo, taxi, copias…", padding = PaddingValues(0.75.rem, 0.625.rem),
                    keyboard = KeyboardOptions(KeyboardCapitalization.Sentences, imeAction = ImeAction.Done), actions = KeyboardActions(onDone = { submit() }),
                )
            }
            Labeled("Categoría") {
                Column(verticalArrangement = Arrangement.spacedBy(0.375.rem)) {
                    for (pair in ExpenseCategory.entries.chunked(2)) Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(0.375.rem)) {
                        for (option in pair) CategoryOption(option, option == chosen, Modifier.weight(1f)) { chosen = option }
                    }
                }
            }
            Labeled("Fecha") {
                val shown = day ?: now.toLocalDate()
                Text(
                    shown.atStartOfDay(now.zone).text("EEE d MMM yyyy") + if (shown == now.toLocalDate()) " (hoy)" else "",
                    Modifier.fillMaxWidth().field(false).clickable(onClickLabel = "Cambiar la fecha", role = Role.Button) {
                        DatePickerDialog(context, { _, y, m, d -> day = LocalDate.of(y, m + 1, d) }, shown.year, shown.monthValue - 1, shown.dayOfMonth)
                            .apply { datePicker.maxDate = System.currentTimeMillis() }.show()
                    }.padding(0.75.rem, 0.625.rem),
                )
            }
            Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically) {
                if (editing != null) {
                    IconButton(R.drawable.hi_trash, "Eliminar este gasto", colors.errorInk) { deleting = true }
                    AppButton("Cancelar", ButtonKind.Ghost) { onClose(null) }
                }
                AppButton(if (saving) "Guardando…" else if (editing != null) "Guardar cambios" else "Apuntar", ButtonKind.Primary, Modifier.weight(1f), enabled = !saving, onClick = ::submit)
            }
        }
    }

    if (deleting && editing != null) ConfirmDialog("¿Eliminar este gasto?", "No se puede deshacer.", "Eliminar", "${editing.name}, ${formatMoney(editing.amount)}", { deleting = false }) {
        deleting = false
        appScope.launch {
            val result = ExpensesStore.delete(editing.id)
            report(result, "Gasto eliminado", "No se pudo eliminar el gasto.")
            if (result != SaveResult.Failed) onClose(null)
        }
    }
}

@Composable
fun Labeled(label: String, content: @Composable () -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(0.5.rem)) {
    Text(label, fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = colors.gray700)
    content()
}

@Composable
private fun CategoryOption(category: ExpenseCategory, chosen: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val shape = RoundedCornerShape(8.dp)
    val ink = if (chosen) colors.accentInk else colors.gray700
    Row(
        modifier.clip(shape).background(if (chosen) colors.accentWash else Color.Transparent).border(1.dp, if (chosen) colors.accentTint else colors.line, shape)
            .selectable(chosen, role = Role.RadioButton, onClick = onClick).heightIn(min = 44.dp).padding(horizontal = 0.625.rem),
        Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically,
    ) {
        HeroIcon(category.icon, ink, 1.125.rem)
        Text(category.label, fontSize = 0.875.remSp, fontWeight = if (chosen) FontWeight.SemiBold else FontWeight.Medium, color = ink, maxLines = 1)
    }
}
