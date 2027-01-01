package app.apunta.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject
import java.time.Instant
import java.time.OffsetDateTime

/** Las columnas que la app no usa se ignoran: la web puede añadir las suyas sin romper esto. */
val AppJson = Json {
    ignoreUnknownKeys = true
    encodeDefaults = true
    coerceInputValues = true
}

@Serializable
enum class Priority(val label: String) {
    @SerialName("low") Low("Baja"),
    @SerialName("medium") Medium("Media"),
    @SerialName("high") High("Alta"),
    @SerialName("urgent") Urgent("Urgente"),
}

@Serializable
enum class Status(val label: String) {
    @SerialName("pending") Pending("Pendiente"),
    @SerialName("in_progress") InProgress("En progreso"),
    @SerialName("completed") Completed("Completada"),
    @SerialName("cancelled") Cancelled("Cancelada"),
}

@Serializable
data class Category(val id: String, val name: String, val color: String? = null, val icon: String? = null)

@Serializable
data class Tag(val id: String, val name: String)

@Serializable
data class Subtask(val id: String, val title: String, val completed: Boolean = false)

@Serializable
data class Profile(
    val id: String,
    @SerialName("full_name") val fullName: String? = null,
    @SerialName("weekly_budget") val weeklyBudget: Double? = null,
    @SerialName("telegram_id") val telegramId: JsonElement? = null,
    @SerialName("moodle_ical_url") val moodleUrl: String? = null,
    @SerialName("notification_enabled") val alertsOn: Boolean = true,
    @SerialName("created_at") val createdAt: String? = null,
)

@Serializable
data class Todo(
    val id: String,
    val title: String,
    val description: String? = null,
    val status: Status = Status.Pending,
    val priority: Priority = Priority.Medium,
    @SerialName("due_date") val dueDate: String? = null,
    @SerialName("completed_at") val completedAt: String? = null,
    @SerialName("category_id") val categoryId: String? = null,
    @SerialName("moodle_uid") val moodleUid: String? = null,
    val reminders: JsonElement? = null,
    @SerialName("created_at") val createdAt: String,
    @SerialName("updated_at") val updatedAt: String,
    val category: Category? = null,
    val subtasks: List<Subtask> = emptyList(),
    val tags: List<Tag> = emptyList(),
) {
    val isDone get() = status == Status.Completed
    val isOpen get() = status == Status.Pending || status == Status.InProgress
    val due: Instant? get() = dueDate?.let(::parseInstant)
}

fun parseInstant(value: String): Instant = OffsetDateTime.parse(value).toInstant()

/** PostgREST devuelve las etiquetas como [{ tag: {…} }]. */
fun todoFromServer(row: JsonObject): Todo {
    val tags = (row["tags"] as? JsonArray).orEmpty().mapNotNull { it.jsonObject["tag"] as? JsonObject }
    return AppJson.decodeFromJsonElement(JsonObject(row + ("tags" to JsonArray(tags))))
}

/** Las mismas que acepta la tabla y que usa el bot de Telegram. */
@Serializable
enum class ExpenseCategory(val label: String) {
    @SerialName("comida") Food("Comida"),
    @SerialName("transporte") Transport("Transporte"),
    @SerialName("universidad") University("Universidad"),
    @SerialName("compras") Shopping("Compras"),
    @SerialName("ocio") Leisure("Ocio"),
    @SerialName("otros") Other("Otros"),
}

@Serializable
data class Expense(
    val id: String,
    val amount: Double,
    val category: ExpenseCategory = ExpenseCategory.Other,
    val description: String? = null,
    @SerialName("spent_at") val spentAt: String,
    /** `app` o `telegram`. */
    val source: String = "app",
) {
    val at: Instant get() = parseInstant(spentAt)
    val name get() = description?.ifBlank { null } ?: category.label
}
