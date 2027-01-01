package app.apunta.ui

import android.graphics.Bitmap
import android.provider.DocumentsContract
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import app.apunta.R
import app.apunta.data.OpenMap
import app.apunta.data.StudyStore
import app.apunta.data.logError
import app.apunta.logic.VisibleNode
import app.apunta.logic.foldableBranches
import app.apunta.logic.layoutMindMap
import app.apunta.logic.local
import app.apunta.logic.mindMapKey
import app.apunta.logic.mindMapToMermaid
import app.apunta.logic.text
import app.apunta.logic.visibleNodes
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun MindMapViewer(explained: () -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(0.75.rem)) {
    val open = StudyStore.map
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(0.75.rem), Alignment.CenterVertically) {
        Text("Mapa mental", Modifier.semantics { heading() }, fontSize = 1.125.remSp, fontWeight = FontWeight.Bold)
        Text(
            open?.savedAt?.let { if (open.fromSaved) "Guardado el ${it.local().text("d 'de' MMMM")}" else "Guardado en tus mapas" }.orEmpty(),
            Modifier.weight(1f), fontSize = 0.75.remSp, color = colors.gray600,
        )
        if (!StudyStore.mapping.busy) IconButton(R.drawable.hi_x_mark, "Cerrar el mapa mental", colors.gray600, 1.125.rem) { StudyStore.closeMap() }
    }
    if (StudyStore.mapping.busy) {
        val shape = RoundedCornerShape(12.dp)
        Column(
            Modifier.fillMaxWidth().background(colors.surface, shape).border(1.dp, colors.line, shape).padding(1.rem, 3.rem).semantics { liveRegion = LiveRegionMode.Polite },
            Arrangement.spacedBy(0.75.rem), Alignment.CenterHorizontally,
        ) {
            Spinner(1.75.rem, colors.accent)
            Muted("Ordenando los conceptos…")
        }
    }
    AiNotice(StudyStore.mapping.error) { StudyStore.retryMap() }
    if (open != null) key(open) { MapCanvas(open, explained) }
}

@Composable
private fun MapCanvas(open: OpenMap, explained: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var collapsed by remember { mutableStateOf(emptySet<String>()) }
    val nodes = remember(collapsed) { visibleNodes(open.tree, collapsed) }
    val branches = remember { foldableBranches(open.tree) }
    val picture = rememberGraphicsLayer()
    val (copied, copy) = rememberCopy()
    val save = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("image/png")) { uri ->
        if (uri != null) scope.launch {
            try {
                // El mapa se pinta con la tarjeta gráfica: hay que pasarlo a memoria normal para comprimirlo
                val bitmap = picture.toImageBitmap().asAndroidBitmap().copy(Bitmap.Config.ARGB_8888, false)
                withContext(Dispatchers.IO) { context.contentResolver.openOutputStream(uri, "wt")!!.use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) } }
                Toasts.success("Mapa descargado")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                logError("No se pudo descargar el mapa", e)
                runCatching { DocumentsContract.deleteDocument(context.contentResolver, uri) }
                Toasts.error("No se pudo descargar el mapa. Inténtalo de nuevo.")
            }
        }
    }

    var scale by remember { mutableFloatStateOf(0f) }
    var offset by remember { mutableStateOf(Offset.Zero) }
    val shape = RoundedCornerShape(12.dp)
    Column(Modifier.clip(shape).background(colors.surface).border(1.dp, colors.line, shape)) {
        BoxWithConstraints(
            Modifier.fillMaxWidth().height(26.rem).clipToBounds().pointerInput(Unit) {
                detectTransformGestures { center, pan, zoom, _ ->
                    val next = (scale * zoom).coerceIn(0.3f, 3f)
                    // Lo que está bajo los dedos no se mueve al acercar
                    offset = center + pan - (center - offset) * (next / scale)
                    scale = next
                }
            },
        ) {
            val width = constraints.maxWidth.toFloat()
            val height = constraints.maxHeight.toFloat()
            val background = colors.surface
            MapNodes(
                nodes,
                Modifier.wrapContentSize(Alignment.TopStart, unbounded = true)
                    .graphicsLayer {
                        scaleX = scale
                        scaleY = scale
                        translationX = offset.x
                        translationY = offset.y
                        transformOrigin = TransformOrigin(0f, 0f)
                    }
                    .onSizeChanged {
                        if (scale > 0f) return@onSizeChanged
                        // Al abrir se ve entero si cabe con letra legible; si no, empieza por el tema
                        scale = minOf(width / it.width, height / it.height, 1f).coerceAtLeast(0.6f)
                        offset = Offset(maxOf(0f, (width - it.width * scale) / 2), (height - it.height * scale) / 2)
                    }
                    .drawWithContent {
                        picture.record {
                            drawRect(background)
                            this@drawWithContent.drawContent()
                        }
                        drawLayer(picture)
                    },
                onExplain = { StudyStore.explainConcept(it.label, it.context); explained() },
                onFold = { collapsed = if (it.path in collapsed) collapsed - it.path else collapsed + it.path },
            )
        }
        HorizontalDivider(color = colors.line)
        Text(
            "Toca un concepto para explicarlo o plegar su rama. Pellizca para acercar, arrastra para moverte.",
            Modifier.fillMaxWidth().background(colors.gray50).padding(0.75.rem, 0.375.rem), fontSize = 0.75.remSp, color = colors.gray600,
        )
    }
    FlowRow(horizontalArrangement = Arrangement.spacedBy(0.5.rem), verticalArrangement = Arrangement.spacedBy(0.5.rem)) {
        AiButton("Descargar PNG", icon = R.drawable.hi_arrow_down_tray) { save.launch("mapa-${mindMapKey(open.tree.label).replace(Regex("[^a-z0-9]+"), "-").trim('-')}.png") }
        if (branches.isNotEmpty()) {
            val all = collapsed.containsAll(branches)
            AppButton(if (all) "Desplegar todo" else "Plegar todo", ButtonKind.Ghost, icon = if (all) R.drawable.hi_arrows_pointing_out else R.drawable.hi_arrows_pointing_in) { collapsed = if (all) emptySet() else branches }
        }
        AppButton(if (copied) "Código copiado" else "Copiar código", ButtonKind.Ghost, icon = R.drawable.hi_clipboard_document) { copy(mindMapToMermaid(open.tree, collapsed)) }
        if (StudyStore.canRebuildMap) AppButton("Generar de nuevo", ButtonKind.Ghost, icon = R.drawable.hi_arrow_path) { StudyStore.rebuildMap() }
    }
}

@Composable
private fun MapNodes(nodes: List<VisibleNode>, modifier: Modifier, onExplain: (VisibleNode) -> Unit, onFold: (VisibleNode) -> Unit) {
    val line = colors.accent.copy(alpha = 0.5f)
    var boxes by remember { mutableStateOf(emptyList<Rect>()) }
    Layout(
        { for (node in nodes) key(node.path) { MapNode(node, { onExplain(node) }) { onFold(node) } } },
        modifier.drawBehind {
            // Un cuadro puede pintarse justo entre plegar y volver a medir
            if (boxes.size != nodes.size) return@drawBehind
            nodes.forEachIndexed { index, node ->
                if (node.parent < 0) return@forEachIndexed
                val from = boxes[node.parent].centerRight
                val to = boxes[index].centerLeft
                val middle = (from.x + to.x) / 2
                drawPath(Path().apply { moveTo(from.x, from.y); cubicTo(middle, from.y, middle, to.y, to.x, to.y) }, line, style = Stroke(1.5.dp.toPx()))
            }
        }.padding(1.rem),
    ) { measurables, _ ->
        val placeables = measurables.map { it.measure(Constraints(maxWidth = 11.rem.roundToPx())) }
        val places = layoutMindMap(nodes, placeables.map { it.width }, placeables.map { it.height }, 2.rem.roundToPx(), 0.625.rem.roundToPx())
        val edge = 1.rem.toPx()
        boxes = places.mapIndexed { i, (x, y) -> Rect(Offset(x + edge, y + edge), Size(placeables[i].width.toFloat(), placeables[i].height.toFloat())) }
        layout(places.indices.maxOf { places[it].first + placeables[it].width }, places.indices.maxOf { places[it].second + placeables[it].height }) {
            placeables.forEachIndexed { i, placeable -> placeable.place(places[i].first, places[i].second) }
        }
    }
}

@Composable
private fun MapNode(node: VisibleNode, onExplain: () -> Unit, onFold: () -> Unit) {
    var menu by remember { mutableStateOf(false) }
    val (fill, ink, line) = when (node.depth) {
        0 -> Triple(colors.accentStrong, Color.White, colors.accentStrong)
        1 -> Triple(colors.accentWash, colors.accentInk, colors.accentTint)
        else -> Triple(colors.surface, colors.gray800, colors.line)
    }
    val shape = RoundedCornerShape(if (node.depth == 0) 20.dp else 8.dp)
    Box {
        Text(
            if (node.hidden > 0) "${node.label} · ${node.hidden} más" else node.label,
            Modifier.clip(shape).background(fill).border(1.dp, line, shape).clickable(onClickLabel = "Opciones", role = Role.Button) { menu = true }.padding(0.75.rem, 0.625.rem),
            color = ink, fontSize = (if (node.depth == 0) 1 else 0.875).remSp, lineHeight = 1.3.em, fontWeight = if (node.depth < 2) FontWeight.SemiBold else null,
        )
        DropdownMenu(menu, { menu = false }, containerColor = colors.surface) {
            DropdownMenuItem({ Text("Explícame esto", fontFamily = Figtree) }, { menu = false; onExplain() }, leadingIcon = { HeroIcon(R.drawable.hi_chat_bubble_left_right, colors.gray700, 1.125.rem) })
            if (node.foldable) {
                val folded = node.hidden > 0
                DropdownMenuItem(
                    { Text(if (folded) "Desplegar rama" else "Plegar rama", fontFamily = Figtree) }, { menu = false; onFold() },
                    leadingIcon = { HeroIcon(if (folded) R.drawable.hi_chevron_down else R.drawable.hi_chevron_up, colors.gray700, 1.125.rem) },
                )
            }
        }
    }
}
