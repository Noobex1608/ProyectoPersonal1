package app.apunta.logic

import app.apunta.data.AppJson
import app.apunta.data.Category
import app.apunta.data.LocalStore
import app.apunta.data.Priority
import app.apunta.data.Status
import app.apunta.data.Tag
import app.apunta.data.Todo
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.time.Instant
import java.text.Collator
import java.util.Locale
import java.util.UUID

/**
 * Cambios de tareas y categorías que no llegaron a Supabase: se guardan en el teléfono y se suben en orden al volver la red.
 *
 * A diferencia de la web, el id de una tarea nueva lo pone el teléfono. Así, si la respuesta se pierde y se
 * vuelve a subir, no se duplica, y las ediciones posteriores no tienen que cambiar de id.
 */
@Serializable
sealed interface TodoOp {
    val id: String

    @Serializable
    @SerialName("create")
    data class Create(
        override val id: String,
        val createdAt: String,
        val data: JsonObject,
        val tags: List<Tag> = emptyList(),
    ) : TodoOp

    /** `tags` null: no se tocan las etiquetas. */
    @Serializable
    @SerialName("update")
    data class Update(override val id: String, val updates: JsonObject, val tags: List<Tag>? = null) : TodoOp

    @Serializable
    @SerialName("delete")
    data class Delete(override val id: String) : TodoOp

    /** Crear o editar: lleva la categoría entera, así que repetirla no cambia nada. */
    @Serializable
    @SerialName("save_category")
    data class SaveCategory(val category: Category) : TodoOp {
        override val id get() = category.id
    }

    @Serializable
    @SerialName("delete_category")
    data class DeleteCategory(override val id: String) : TodoOp
}

/** La categoría que pone este cambio a una tarea, si la toca. */
val TodoOp.categoryId: String?
    get() = when (this) {
        is TodoOp.Create -> data["category_id"]
        is TodoOp.Update -> updates["category_id"]
        else -> null
    }?.jsonPrimitive?.contentOrNull

private val opsSerializer = ListSerializer(TodoOp.serializer())
private fun opsKey(userId: String) = "outbox-todos-$userId.json"

fun LocalStore.loadOps(userId: String): List<TodoOp> =
    read(opsKey(userId))?.let { runCatching { AppJson.decodeFromString(opsSerializer, it) }.getOrNull() }.orEmpty()

fun LocalStore.saveOps(userId: String, ops: List<TodoOp>) {
    if (ops.isEmpty()) delete(opsKey(userId)) else write(opsKey(userId), AppJson.encodeToString(opsSerializer, ops))
}

fun newCreate(data: JsonObject, tags: List<Tag>, now: Instant = Instant.now()) =
    TodoOp.Create(UUID.randomUUID().toString(), now.toString(), data, tags)

fun List<TodoOp>.withUpdate(id: String, updates: JsonObject, tags: List<Tag>?): List<TodoOp> {
    if (none { it.id == id && it !is TodoOp.Delete }) return this + TodoOp.Update(id, updates, tags)
    return map { op ->
        when {
            op.id != id -> op
            op is TodoOp.Create -> op.copy(data = JsonObject(op.data + updates), tags = tags ?: op.tags)
            op is TodoOp.Update -> op.copy(updates = JsonObject(op.updates + updates), tags = tags ?: op.tags)
            else -> op
        }
    }
}

/** El borrado se manda aunque la tarea se creara sin red: pudo llegar al servidor sin que llegara la respuesta. */
fun List<TodoOp>.withDelete(id: String): List<TodoOp> = filter { it.id != id } + TodoOp.Delete(id)

/** Las categorías van delante: una tarea no puede subirse antes que la categoría que usa. */
fun List<TodoOp>.withCategory(op: TodoOp): List<TodoOp> {
    val (categories, todos) = filter { it.id != op.id }.partition { it is TodoOp.SaveCategory || it is TodoOp.DeleteCategory }
    return categories + op + if (op is TodoOp.DeleteCategory) todos.withoutCategory(op.id) else todos
}

/** Al borrar una categoría, las tareas por subir que la usaban se quedan sin ella; si no, el servidor las rechazaría. */
fun List<TodoOp>.withoutCategory(id: String): List<TodoOp> {
    val none = columns("category_id" to null)
    return map { op ->
        when {
            op.categoryId != id -> op
            op is TodoOp.Create -> op.copy(data = JsonObject(op.data + none))
            op is TodoOp.Update -> op.copy(updates = JsonObject(op.updates + none))
            else -> op
        }
    }
}

/**
 * La bandeja tras subir `done`. Si la tarea se editó mientras se subía, `done` ya no está tal cual y en su lugar
 * hay una versión más nueva: lo que falte por subir se queda.
 */
fun List<TodoOp>.afterUpload(done: TodoOp): List<TodoOp> = mapNotNull { op ->
    when {
        op === done -> null
        op.id == done.id && op is TodoOp.Create -> TodoOp.Update(op.id, op.data, op.tags)
        else -> op
    }
}

/** Lo que debe verse: las tareas del servidor con los cambios pendientes encima; las creadas, primero. */
fun applyOps(server: List<Todo>, ops: List<TodoOp>, categories: List<Category>): List<Todo> {
    var list = server
    val created = mutableListOf<Todo>()
    for (op in ops) when (op) {
        is TodoOp.Create -> {
            list = list.filter { it.id != op.id }
            created.add(0, localTodo(op, categories))
        }
        is TodoOp.Update -> list = list.map { if (it.id == op.id) patch(it, op, categories) else it }
        is TodoOp.Delete -> list = list.filter { it.id != op.id }
        is TodoOp.SaveCategory -> list = list.map { if (it.categoryId == op.id) it.copy(category = op.category) else it }
        is TodoOp.DeleteCategory -> list = list.map { if (it.categoryId == op.id) it.copy(categoryId = null, category = null) else it }
    }
    return created + list
}

private val alphabetical = Collator.getInstance(Locale.forLanguageTag("es"))

fun applyCategoryOps(server: List<Category>, ops: List<TodoOp>): List<Category> = ops.fold(server) { list, op ->
    when (op) {
        is TodoOp.SaveCategory -> list.filter { it.id != op.id } + op.category
        is TodoOp.DeleteCategory -> list.filter { it.id != op.id }
        else -> list
    }
}.sortedWith { a, b -> alphabetical.compare(a.name, b.name) }

private fun localTodo(op: TodoOp.Create, categories: List<Category>): Todo {
    val base = Todo(id = op.id, title = "", createdAt = op.createdAt, updatedAt = op.createdAt)
    return patch(base, TodoOp.Update(op.id, op.data, op.tags), categories)
}

private fun patch(todo: Todo, op: TodoOp.Update, categories: List<Category>): Todo {
    val merged = JsonObject(AppJson.encodeToJsonElement(todo).jsonObject + op.updates)
    val next = AppJson.decodeFromJsonElement<Todo>(merged)
    val category = op.updates["category_id"]?.let { id -> categories.find { it.id == id.jsonPrimitive.contentOrNull } }
    return next.copy(
        category = if ("category_id" in op.updates) category else todo.category,
        tags = op.tags ?: todo.tags,
    )
}

/** { columna: valor } para insertar o actualizar; los null se mandan como null. */
fun columns(vararg values: Pair<String, Any?>) = JsonObject(
    values.associate { (key, value) ->
        key to when (value) {
            null -> JsonNull
            is JsonElement -> value
            is Number -> JsonPrimitive(value)
            is Status -> AppJson.encodeToJsonElement(value)
            is Priority -> AppJson.encodeToJsonElement(value)
            else -> JsonPrimitive(value.toString())
        }
    },
)
