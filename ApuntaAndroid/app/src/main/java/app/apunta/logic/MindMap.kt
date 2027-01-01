package app.apunta.logic

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.text.Normalizer
import java.util.Locale

@Serializable
data class MindMapNode(val label: String, val children: List<MindMapNode> = emptyList()) {
    val size: Int get() = 1 + children.sumOf { it.size }
}

/** Niveles por debajo del tema central. */
private const val MAX_DEPTH = 3
private const val MAX_CHILDREN = 8
private const val MAX_NODES = 45
private const val MAX_LABEL = 60

const val ROOT_PATH = "0"

private val LABEL_KEYS = listOf("label", "tema", "idea", "titulo", "title", "name", "nombre", "text", "texto")
private val CHILDREN_KEYS = listOf("children", "hijos", "ramas", "detalles", "subtemas", "nodes", "items")

/** Sin Markdown ni los caracteres que rompen el código Mermaid, y corto. Igual que en la web: los mapas se comparten. */
fun sanitizeLabel(raw: String): String {
    val text = raw.replace(Regex("\\*\\*|__|`"), "").replace("::", ":").replace("\"", "")
        .replace(Regex("[()\\[\\]{}<>]"), " ").replace(Regex("\\s+"), " ").replace(Regex(" ([,.;:?!…])"), "$1")
        .trim().replace(Regex("^[-*•·\\s]+"), "").replace(Regex("[,;:\\s]+$"), "")
    if (text.length <= MAX_LABEL) return text
    val cut = text.take(MAX_LABEL - 1)
    val space = cut.lastIndexOf(' ')
    return (if (space > MAX_LABEL / 2) cut.take(space) else cut).trim() + "…"
}

private fun labelOf(value: JsonElement): String = when (value) {
    is JsonPrimitive -> if (value.isString) value.content else ""
    is JsonObject -> LABEL_KEYS.firstNotNullOfOrNull { (value[it] as? JsonPrimitive)?.takeIf { text -> text.isString }?.content }.orEmpty()
    else -> ""
}

private fun childrenOf(value: JsonElement): List<JsonElement> =
    (value as? JsonObject)?.let { node -> CHILDREN_KEYS.firstNotNullOfOrNull { node[it] as? JsonArray } }.orEmpty()

/** Un árbol limpio y acotado de lo que mandó la IA o estaba guardado; null si no sirve. */
fun mindMapFrom(value: JsonElement): MindMapNode? {
    class Draft(val label: String, val source: JsonElement) {
        val children = mutableListOf<Draft>()
        fun build(): MindMapNode = MindMapNode(label, children.map { it.build() })
    }

    val root = Draft(sanitizeLabel(labelOf(value)).ifEmpty { return null }, value)
    var left = MAX_NODES - 1
    var level = listOf(root)
    // Por niveles: si hay que recortar, se pierden detalles y no ramas principales
    repeat(MAX_DEPTH) {
        for (node in level) for (child in childrenOf(node.source)) {
            if (left <= 0 || node.children.size >= MAX_CHILDREN) break
            val label = sanitizeLabel(labelOf(child))
            if (label.isEmpty() || node.children.any { it.label.equals(label, ignoreCase = true) }) continue
            node.children += Draft(label, child)
            left--
        }
        level = level.flatMap { it.children }
    }
    return root.build().takeIf { it.children.isNotEmpty() }
}

/** El mismo tema escrito con otras mayúsculas, tildes o espacios abre el mismo mapa. */
fun mindMapKey(text: String): String =
    Normalizer.normalize(text, Normalizer.Form.NFD).replace(Regex("[\\u0300-\\u036f]"), "").lowercase(Locale.ROOT)
        .replace(Regex("\\s+"), " ").trim().take(300)

/** «0» es el tema central y «0_2_1» el segundo hijo de su tercera rama. */
fun childPath(parent: String, index: Int) = "${parent}_$index"

fun foldableBranches(tree: MindMapNode): Set<String> =
    tree.children.indices.filter { tree.children[it].children.isNotEmpty() }.map { childPath(ROOT_PATH, it) }.toSet()

/** Un nodo a la vista. [hidden]: cuántas ideas oculta si está plegado. */
data class VisibleNode(val path: String, val label: String, val depth: Int, val parent: Int, val hidden: Int, val foldable: Boolean, val context: List<String>)

fun visibleNodes(tree: MindMapNode, collapsed: Set<String>): List<VisibleNode> = buildList {
    fun walk(node: MindMapNode, path: String, depth: Int, parent: Int, context: List<String>) {
        val folded = path in collapsed
        val index = size
        add(VisibleNode(path, node.label, depth, parent, if (folded) node.size - 1 else 0, depth > 0 && node.children.isNotEmpty(), context))
        if (!folded) node.children.forEachIndexed { i, child -> walk(child, childPath(path, i), depth + 1, index, context + node.label) }
    }
    walk(tree, ROOT_PATH, 0, -1, emptyList())
}

fun mindMapToMermaid(tree: MindMapNode, collapsed: Set<String>): String = "mindmap\n" + visibleNodes(tree, collapsed).joinToString("\n") {
    val label = if (it.hidden > 0) "${it.label} · ${it.hidden} más" else it.label
    "  ".repeat(it.depth + 1) + "n${it.path}" + when (it.depth) {
        0 -> "(($label))"
        1 -> "[$label]"
        else -> "($label)"
    }
}

/**
 * Dónde va cada nodo: el tema a la izquierda, una columna por nivel y cada padre centrado con sus hijos.
 * Recibe y devuelve píxeles, en el orden de [nodes].
 */
fun layoutMindMap(nodes: List<VisibleNode>, widths: List<Int>, heights: List<Int>, gapX: Int, gapY: Int): List<Pair<Int, Int>> {
    val columns = IntArray((nodes.maxOfOrNull { it.depth } ?: 0) + 1)
    nodes.forEachIndexed { i, node -> columns[node.depth] = maxOf(columns[node.depth], widths[i]) }
    val x = columns.runningFold(0) { at, width -> at + width + gapX }
    val y = IntArray(nodes.size)
    val children = nodes.indices.groupBy { nodes[it].parent }
    fun place(index: Int, top: Int): Int {
        val inner = children[index].orEmpty()
        if (inner.isEmpty()) {
            y[index] = top
            return top + heights[index] + gapY
        }
        val total = inner.sumOf { spanOf(it, children, heights, gapY) } - gapY
        // Un padre más alto que todos sus hijos juntos: ellos se centran con él
        var next = top + maxOf(0, (heights[index] - total) / 2)
        for (child in inner) next = place(child, next)
        val first = y[inner.first()]
        val last = y[inner.last()] + heights[inner.last()]
        y[index] = maxOf(top, (first + last - heights[index]) / 2)
        return maxOf(next, y[index] + heights[index] + gapY)
    }
    if (nodes.isNotEmpty()) place(0, 0)
    return nodes.indices.map { x[nodes[it].depth] to y[it] }
}

private fun spanOf(index: Int, children: Map<Int, List<Int>>, heights: List<Int>, gapY: Int): Int =
    maxOf(heights[index] + gapY, children[index].orEmpty().sumOf { spanOf(it, children, heights, gapY) })
