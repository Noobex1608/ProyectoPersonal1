package app.apunta.logic

import app.apunta.data.Expense
import app.apunta.data.Status
import app.apunta.data.Todo
import app.apunta.data.parseInstant
import java.time.ZoneId
import java.util.Locale

private val NEEDS_QUOTES = Regex("[\";\r\n]")

private fun cell(value: String?) = value.orEmpty().let { if (NEEDS_QUOTES.containsMatchIn(it)) "\"${it.replace("\"", "\"\"")}\"" else it }

/** Punto y coma y BOM para que Excel en español lo abra en columnas y con tildes. */
fun toCsv(header: List<String>, rows: List<List<String?>>): String =
    "\uFEFF" + (listOf(header) + rows).joinToString("") { row -> row.joinToString(";") { cell(it) } + "\r\n" }

private fun dateTime(value: String?, zone: ZoneId) = value?.let { parseInstant(it).local(zone).text("yyyy-MM-dd HH:mm") }

/** Los nombres de la descarga de la web, para que los dos archivos se puedan juntar. */
private val Status.csvName get() = when (this) {
    Status.InProgress -> "En curso"
    Status.Completed -> "Hecha"
    else -> label
}

fun todosCsv(todos: List<Todo>, zone: ZoneId = ZoneId.systemDefault()) = toCsv(
    listOf("Título", "Descripción", "Estado", "Prioridad", "Materia", "Etiquetas", "Entrega", "Completada", "Subtareas hechas", "Creada"),
    todos.map { t ->
        listOf(
            t.title, t.description, t.status.csvName, t.priority.label, t.category?.name, t.tags.joinToString(", ") { it.name },
            dateTime(t.dueDate, zone), dateTime(t.completedAt, zone),
            if (t.subtasks.isEmpty()) null else "${t.subtasks.count { it.completed }}/${t.subtasks.size}",
            dateTime(t.createdAt, zone),
        )
    },
)

fun expensesCsv(expenses: List<Expense>, zone: ZoneId = ZoneId.systemDefault()) = toCsv(
    listOf("Fecha", "Importe", "Categoría", "Descripción", "Apuntado desde"),
    expenses.map { e ->
        // Punto decimal: el número se reconoce como número al abrirlo
        listOf(dateTime(e.spentAt, zone), "%.2f".format(Locale.ROOT, e.amount), e.category.label, e.description, e.source.capitalized())
    },
)
