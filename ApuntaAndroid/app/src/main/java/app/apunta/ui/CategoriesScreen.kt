package app.apunta.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import app.apunta.R
import app.apunta.data.Category
import app.apunta.data.SaveResult
import app.apunta.data.Todo
import app.apunta.data.TodosStore
import app.apunta.data.appScope
import app.apunta.logic.daysBetween
import app.apunta.logic.local
import java.time.ZonedDateTime
import java.util.UUID
import kotlinx.coroutines.launch

private val SWATCHES = listOf(
    "#F06543" to "Tomate", "#F09D51" to "Arena", "#D9A21B" to "Mostaza", "#6BA368" to "Hoja", "#2A9D8F" to "Verde azulado",
    "#3D7EA6" to "Mar", "#6C63A8" to "Lavanda", "#C2577A" to "Frambuesa", "#8D6E63" to "Cacao", "#5F6B73" to "Pizarra",
)

private val PRESETS = listOf(
    Category("", "Universidad", "#3D7EA6", "academic-cap"), Category("", "Trabajo", "#F09D51", "briefcase"), Category("", "Personal", "#6BA368", "home"),
)

/** Lo que hay escrito en el editor; sin `id`, es una categoría nueva. */
private data class CategoryForm(val id: String? = null, val name: String = "", val icon: String? = null, val color: String = SWATCHES[0].first) : java.io.Serializable

private suspend fun save(category: Category, isNew: Boolean): Boolean {
    val result = TodosStore.saveCategory(category)
    if (isNew) report(result, "«${category.name}» creada", "No se pudo crear la categoría. Inténtalo de nuevo.")
    else report(result, "«${category.name}» actualizada", "No se pudo guardar la categoría. Inténtalo de nuevo.")
    return result != SaveResult.Failed
}

@Composable
fun CategoriesScreen(openTasks: (String) -> Unit) {
    var form by rememberSaveable { mutableStateOf<CategoryForm?>(null) }
    // El error del nombre sale al intentar guardar o después de escribir algo
    var touched by rememberSaveable { mutableStateOf(false) }
    var deleting by rememberSaveable { mutableStateOf<String?>(null) }
    val now = rememberNow()
    val scroll = rememberScrollState()
    val categories = TodosStore.categories
    val byCategory = TodosStore.todos.groupBy { it.categoryId }
    val uncategorized = byCategory[null].orEmpty().count { it.isOpen }

    fun nameError(form: CategoryForm): String? = when {
        form.name.isBlank() -> "Ponle un nombre a la categoría"
        categories.any { it.id != form.id && it.name.trim().equals(form.name.trim(), ignoreCase = true) } -> "Ya tienes una categoría con ese nombre"
        else -> null
    }
    val edit = { next: CategoryForm? ->
        form = next
        touched = false
        // El editor sale arriba del todo
        if (next != null) appScope.launch { scroll.scrollTo(0) }
    }

    BackHandler(form != null) { edit(null) }

    Column(
        Modifier.fillMaxSize().imePadding().verticalScroll(scroll).padding(0.75.rem, 1.rem)
            .padding(bottom = 1.rem + WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.widthIn(max = 720.dp).fillMaxWidth()) {
            Text("Categorías", Modifier.semantics { heading() }, fontSize = 2.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.2.em, letterSpacing = (-0.02).em)
            val summary = if (categories.isEmpty()) "Todavía no tienes categorías" else listOfNotNull(
                "${categories.size} ${if (categories.size == 1) "categoría" else "categorías"}",
                if (uncategorized > 0) "$uncategorized ${if (uncategorized == 1) "tarea" else "tareas"} sin categoría" else null,
            ).joinToString(" · ")
            Text(summary, Modifier.padding(top = 0.25.rem, bottom = 1.rem), fontSize = 0.875.remSp, color = colors.gray500)

            when (val current = form) {
                null -> AppButton("Nueva categoría", ButtonKind.Primary, Modifier.padding(bottom = 1.5.rem).fillMaxWidth(), R.drawable.hi_plus) { edit(CategoryForm()) }
                else -> key(current.id) {
                    Composer(current, if (touched) nameError(current) else null, { form = it; touched = touched || it.name.isNotBlank() }, { edit(null) }) {
                        touched = true
                        if (nameError(current) == null && !TodosStore.saving) appScope.launch {
                            val category = Category(current.id ?: UUID.randomUUID().toString(), current.name.trim(), current.color, current.icon)
                            if (save(category, current.id == null)) edit(null)
                        }
                    }
                }
            }

            val shape = RoundedCornerShape(12.dp)
            Column(Modifier.fillMaxWidth().shadow(1.dp, shape).background(colors.surface, shape).border(1.dp, colors.line, shape).clip(shape)) {
                when {
                    categories.isEmpty() && TodosStore.loading -> Skeleton()
                    categories.isEmpty() -> Presets()
                    else -> {
                        categories.forEachIndexed { i, category ->
                            key(category.id) {
                                if (i > 0) HorizontalDivider(color = colors.line)
                                CategoryRow(
                                    category, byCategory[category.id].orEmpty(), now, editing = form?.id == category.id,
                                    onOpen = { openTasks(category.id) }, onDelete = { deleting = category.id },
                                    onEdit = { edit(CategoryForm(category.id, category.name, category.icon, category.color ?: SWATCHES[0].first)) },
                                )
                            }
                        }
                        if (uncategorized > 0) {
                            HorizontalDivider(color = colors.line)
                            Row(
                                Modifier.fillMaxWidth().background(colors.gray50).clickable(role = Role.Button) { openTasks(NO_CATEGORY) }.heightIn(min = 48.dp).padding(horizontal = 1.rem),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    "$uncategorized ${if (uncategorized == 1) "tarea pendiente" else "tareas pendientes"} sin categoría",
                                    Modifier.weight(1f), fontSize = 0.875.remSp, color = colors.gray700,
                                )
                                HeroIcon(R.drawable.hi_chevron_right, colors.gray700, 1.125.rem)
                            }
                        }
                    }
                }
            }
        }
    }

    categories.find { it.id == deleting }?.let { category ->
        val count = byCategory[category.id].orEmpty().size
        ConfirmDialog(
            "¿Eliminar «${category.name}»?",
            when (count) {
                0 -> "No tiene tareas. No se puede deshacer."
                1 -> "Su tarea no se borra: se quedará sin categoría."
                else -> "Sus $count tareas no se borran: se quedarán sin categoría."
            },
            "Eliminar", onCancel = { deleting = null },
        ) {
            deleting = null
            if (form?.id == category.id) edit(null)
            appScope.launch { report(TodosStore.deleteCategory(category.id), "«${category.name}» eliminada", "No se pudo eliminar la categoría. Inténtalo de nuevo.") }
        }
    }
}

@Composable
private fun CategoryRow(
    category: Category, todos: List<Todo>, now: ZonedDateTime, editing: Boolean, onOpen: () -> Unit, onEdit: () -> Unit, onDelete: () -> Unit,
) {
    val open = todos.filter { it.isOpen }
    val done = todos.count { it.isDone }
    val overdue = open.count { t -> t.due?.let { daysBetween(now, it.local(now.zone)) < 0 } == true }
    Row(Modifier.background(if (editing) colors.accentWash else Color.Transparent).height(IntrinsicSize.Min), verticalAlignment = Alignment.CenterVertically) {
        Row(
            Modifier.weight(1f).fillMaxHeight().clickable(onClickLabel = "Ver sus tareas", role = Role.Button, onClick = onOpen).padding(start = 0.75.rem, top = 0.875.rem, bottom = 0.875.rem),
            Arrangement.spacedBy(0.75.rem), Alignment.CenterVertically,
        ) {
            CategoryTile(category.icon, category.name, category.color, 2.5.rem)
            Column(Modifier.weight(1f), Arrangement.spacedBy(0.25.rem)) {
                Text(category.name, fontWeight = FontWeight.SemiBold, lineHeight = 1.35.em, maxLines = 1, overflow = TextOverflow.Ellipsis)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(0.5.rem), verticalArrangement = Arrangement.spacedBy(0.25.rem), itemVerticalAlignment = Alignment.CenterVertically) {
                    if (overdue > 0) Chip("$overdue ${if (overdue == 1) "vencida" else "vencidas"}", colors.errorWash, colors.errorInk)
                    val counts = listOfNotNull(
                        if (open.isNotEmpty()) "${open.size} ${if (open.size == 1) "pendiente" else "pendientes"}" else null,
                        if (done > 0) "$done ${if (done == 1) "hecha" else "hechas"}" else null,
                    ).joinToString(" · ").ifEmpty { "Sin tareas" }
                    Text(counts, fontSize = 0.8125.remSp, color = colors.gray500)
                    if (category.id in TodosStore.unsyncedIds) Unsynced()
                }
                // Lo hecho sobre el total, con el color de la categoría
                if (open.size + done > 0) Box(Modifier.padding(top = 0.125.rem).widthIn(max = 240.dp).fillMaxWidth().height(4.dp).background(colors.surfaceMuted, CircleShape)) {
                    val part by animateFloatAsState(done.toFloat() / (open.size + done))
                    Box(Modifier.fillMaxWidth(part).fillMaxHeight().background(categoryColor(category.color), CircleShape))
                }
            }
            val next = open.filter { it.due != null }.minByOrNull { it.due!! }
            if (next != null) Countdown(next, now) else if (open.isNotEmpty()) Text("Sin fecha", fontSize = 0.75.remSp, color = colors.gray500)
        }
        IconButton(R.drawable.hi_pencil_square, "Editar ${category.name}", colors.gray500, 1.125.rem, Modifier.width(40.dp), onClick = onEdit)
        IconButton(R.drawable.hi_trash, "Eliminar ${category.name}", colors.gray500, 1.125.rem, Modifier.width(40.dp), onClick = onDelete)
    }
}

/** Sin categorías todavía: tres de un toque. */
@Composable
private fun Presets() = Column(Modifier.fillMaxWidth().padding(1.5.rem, 3.rem), horizontalAlignment = Alignment.CenterHorizontally) {
    HeroIcon(R.drawable.hi_tag, colors.gray400, 2.5.rem)
    Text("Agrupa tus tareas por asignatura o tema", Modifier.padding(top = 0.75.rem), fontSize = 1.125.remSp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
    Text(
        "Con categorías ves de un vistazo cuánto te queda en cada materia. Empieza con una de estas o crea la tuya.",
        Modifier.padding(top = 0.5.rem, bottom = 1.5.rem), fontSize = 0.875.remSp, color = colors.gray500, textAlign = TextAlign.Center,
    )
    FlowRow(horizontalArrangement = Arrangement.spacedBy(0.5.rem, Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(0.5.rem)) {
        for (preset in PRESETS) {
            val shape = RoundedCornerShape(12.dp)
            Row(
                Modifier.clip(shape).border(1.dp, colors.gray300, shape).clickable(enabled = !TodosStore.saving, role = Role.Button) {
                    appScope.launch { save(preset.copy(id = UUID.randomUUID().toString()), isNew = true) }
                }.heightIn(min = 48.dp).padding(start = 0.375.rem, end = 1.rem),
                Arrangement.spacedBy(0.625.rem), Alignment.CenterVertically,
            ) {
                CategoryTile(preset.icon, preset.name, preset.color, 2.rem, 8.dp)
                Text(preset.name, fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
private fun Composer(form: CategoryForm, error: String?, onChange: (CategoryForm) -> Unit, onCancel: () -> Unit, onSubmit: () -> Unit) {
    val isNew = form.id == null
    val saving = TodosStore.saving
    val focus = remember { FocusRequester() }
    var picking by rememberSaveable { mutableStateOf(false) }
    val custom = SWATCHES.none { it.first.equals(form.color, ignoreCase = true) }
    val name = form.name.trim()
    // Al editar no: el teclado taparía los colores y los iconos
    LaunchedEffect(Unit) { if (isNew) focus.requestFocus() }

    val shape = RoundedCornerShape(12.dp)
    Column(
        Modifier.padding(bottom = 1.rem).fillMaxWidth().shadow(1.dp, shape).background(colors.surface, shape).border(1.dp, colors.line, shape).padding(1.25.rem),
        Arrangement.spacedBy(1.25.rem),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(if (isNew) "Nueva categoría" else "Editar categoría", Modifier.weight(1f).semantics { heading() }, fontSize = 1.125.remSp, fontWeight = FontWeight.SemiBold)
            IconButton(R.drawable.hi_x_mark, if (isNew) "Cerrar" else "Cancelar la edición", colors.gray500, onClick = onCancel)
        }

        // Cómo se verá en la lista y en cada tarea
        Row(
            Modifier.fillMaxWidth().background(colors.gray50, shape).border(1.dp, colors.line, shape).padding(0.875.rem).clearAndSetSemantics {},
            Arrangement.spacedBy(0.875.rem), Alignment.CenterVertically,
        ) {
            CategoryTile(form.icon, name, form.color, 3.rem)
            Column(verticalArrangement = Arrangement.spacedBy(0.375.rem)) {
                Text(
                    name.ifEmpty { "Nombre de la categoría" }, color = if (name.isEmpty()) colors.gray500 else colors.gray900,
                    fontWeight = if (name.isEmpty()) FontWeight.Medium else FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(0.375.rem), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(0.75.rem).border(1.5.dp, colors.gray400, CircleShape))
                    Text("Así se verá en tus tareas", fontSize = 0.75.remSp, color = colors.gray500, maxLines = 1)
                    Box(Modifier.size(0.5.rem).background(categoryColor(form.color), CircleShape))
                    Text(name.ifEmpty { "Categoría" }, fontSize = 0.75.remSp, fontWeight = FontWeight.SemiBold, color = colors.gray700, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }

        Field("Nombre") {
            AppTextField(
                form.name, { onChange(form.copy(name = it.take(40))) }, "Nombre", Modifier.fillMaxWidth().focusRequester(focus), "Física, Trabajo, Inglés…",
                padding = PaddingValues(0.75.rem, 0.625.rem), actions = KeyboardActions(onDone = { onSubmit() }),
                keyboard = KeyboardOptions(KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
            )
            if (error != null) Row(Modifier.semantics { liveRegion = LiveRegionMode.Polite }, Arrangement.spacedBy(0.375.rem), Alignment.CenterVertically) {
                HeroIcon(R.drawable.hi_exclamation_circle, colors.errorInk, 1.rem)
                Text(error, fontSize = 0.8125.remSp, color = colors.errorInk)
            }
        }

        Field("Color") {
            Grid(SWATCHES.size + 1, 6) { i ->
                val swatch = SWATCHES.getOrNull(i)
                val chosen = if (swatch == null) custom else swatch.first.equals(form.color, ignoreCase = true)
                Option(chosen, swatch?.second ?: "Otro color", { if (swatch == null) picking = true else onChange(form.copy(color = swatch.first)) }) {
                    val fill = if (swatch != null) categoryColor(swatch.first) else if (custom) categoryColor(form.color) else colors.surface
                    Box(
                        Modifier.size(2.625.rem).border(2.dp, if (chosen) colors.gray900 else Color.Transparent, CircleShape).padding(4.dp).background(fill, CircleShape)
                            .then(if (swatch == null && !custom) Modifier.border(1.5.dp, colors.gray400, CircleShape) else Modifier),
                        Alignment.Center,
                    ) {
                        if (chosen) HeroIcon(R.drawable.hi_check, Color.White, 1.rem)
                        else if (swatch == null) HeroIcon(R.drawable.hi_eye_dropper, colors.gray500, 1.rem)
                    }
                }
            }
        }

        Field("Icono") {
            Grid(CATEGORY_ICONS.size + 1, 6) { i ->
                val option = CATEGORY_ICONS.getOrNull(i - 1)
                val chosen = form.icon == option?.key
                Option(chosen, option?.name ?: "Sin icono: se usa la inicial", { onChange(form.copy(icon = option?.key)) }) {
                    val box = RoundedCornerShape(8.dp)
                    Box(
                        Modifier.size(2.625.rem).background(if (chosen) colors.accentWash else Color.Transparent, box).border(1.dp, if (chosen) colors.accentTint else Color.Transparent, box),
                        Alignment.Center,
                    ) {
                        if (option != null) HeroIcon(option.icon, if (chosen) colors.accentInk else colors.gray700)
                        else Text(initial(form.name), fontSize = 0.9375.remSp, fontWeight = FontWeight.Bold, color = colors.gray500)
                    }
                }
            }
        }

        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(0.5.rem)) {
            if (!isNew) AppButton("Cancelar", ButtonKind.Secondary, onClick = onCancel)
            AppButton(
                if (saving) "Guardando…" else if (isNew) "Crear categoría" else "Guardar cambios", ButtonKind.Primary, Modifier.weight(1f),
                if (isNew && !saving) R.drawable.hi_plus else null, enabled = !saving, onClick = onSubmit,
            )
        }
    }

    if (picking) ColorPicker(form.color, { picking = false }) {
        picking = false
        onChange(form.copy(color = it))
    }
}

@Composable
private fun Field(label: String, content: @Composable () -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(0.5.rem)) {
    Text(label, fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = colors.gray700)
    content()
}

@Composable
private fun Grid(count: Int, columns: Int, cell: @Composable (Int) -> Unit) = Column {
    for (row in (0 until count).chunked(columns)) Row(Modifier.fillMaxWidth()) {
        for (i in row) Box(Modifier.weight(1f), Alignment.Center) { cell(i) }
        repeat(columns - row.size) { Box(Modifier.weight(1f)) }
    }
}

@Composable
private fun Option(chosen: Boolean, label: String, onClick: () -> Unit, content: @Composable () -> Unit) = Box(
    Modifier.fillMaxWidth().heightIn(min = 44.dp).clip(RoundedCornerShape(8.dp)).selectable(chosen, role = Role.RadioButton, onClick = onClick).semantics { contentDescription = label },
    Alignment.Center,
) { content() }

/** Android no trae selector de color: tono, intensidad y claridad. */
@Composable
private fun ColorPicker(start: String, onCancel: () -> Unit, onPick: (String) -> Unit) {
    var hsv by rememberSaveable { mutableStateOf(FloatArray(3).also { runCatching { android.graphics.Color.colorToHSV(android.graphics.Color.parseColor(start), it) } }) }
    val hex = "#%06X".format(android.graphics.Color.HSVToColor(hsv) and 0xFFFFFF)
    Modal(Color(0x801A1C1D), 420.dp, onCancel) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(1.5.rem)) {
            Text("Otro color", Modifier.semantics { heading() }, fontSize = 1.25.remSp, fontWeight = FontWeight.Bold)
            Box(Modifier.padding(vertical = 1.rem).fillMaxWidth().height(3.rem).background(categoryColor(hex), RoundedCornerShape(8.dp)))
            listOf("Tono" to 360f, "Intensidad" to 1f, "Claridad" to 1f).forEachIndexed { i, (label, max) ->
                Text(label, fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = colors.gray700)
                Slider(hsv[i], { value -> hsv = hsv.copyOf().also { it[i] = value } }, Modifier.semantics { contentDescription = label }, valueRange = 0f..max, colors = SliderDefaults.colors(inactiveTrackColor = colors.gray300))
            }
            Row(Modifier.fillMaxWidth().padding(top = 0.5.rem), Arrangement.spacedBy(0.5.rem, Alignment.End)) {
                AppButton("Cancelar", ButtonKind.Ghost, onClick = onCancel)
                AppButton("Usar este color", ButtonKind.Primary) { onPick(hex) }
            }
        }
    }
}
