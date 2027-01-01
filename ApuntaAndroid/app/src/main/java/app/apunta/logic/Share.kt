package app.apunta.logic

private const val MAX_TITLE = 120

/**
 * Lo compartido desde otra app, como título y descripción de una tarea. Muchas apps mandan todo en el texto y sin
 * título, así que entonces el título es la primera línea.
 */
fun sharedToTodo(subject: String?, text: String?): Pair<String, String>? {
    var title = subject.orEmpty().trim()
    var body = text.orEmpty().trim()
    if (title.isEmpty()) {
        title = body.lineSequence().first().trim()
        body = body.lineSequence().drop(1).joinToString("\n").trim()
    }
    if (title.isEmpty()) return null
    if (title.length > MAX_TITLE) {
        // El título largo se corta y entero va a la descripción
        body = listOf(title, body).filter { it.isNotEmpty() }.joinToString("\n")
        title = title.take(MAX_TITLE - 1).trimEnd() + "…"
    }
    return title to body
}
