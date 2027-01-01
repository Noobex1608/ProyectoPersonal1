package app.apunta.data

import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import app.apunta.logic.TodoOp
import app.apunta.logic.afterUpload
import app.apunta.logic.applyCategoryOps
import app.apunta.logic.applyOps
import app.apunta.logic.categoryId
import app.apunta.logic.columns
import app.apunta.logic.loadOps
import app.apunta.logic.newCreate
import app.apunta.logic.saveOps
import app.apunta.logic.withCategory
import app.apunta.logic.withDelete
import app.apunta.logic.withUpdate
import app.apunta.logic.withoutCategory
import app.apunta.ui.Toasts
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.jsonObject
import java.time.Instant

/** `Queued`: guardado en el teléfono, pendiente de subir. */
enum class SaveResult { Saved, Queued, Failed }

/** Las tareas de la cuenta, con sus categorías y etiquetas: lo del servidor más la bandeja de cambios sin subir. */
object TodosStore {
    private lateinit var files: LocalStore
    private var userId: String? = null

    private var server by mutableStateOf<List<Todo>>(emptyList())
    private var ops by mutableStateOf<List<TodoOp>>(emptyList())
    private var serverCategories by mutableStateOf<List<Category>>(emptyList())
    var tags by mutableStateOf<List<Tag>>(emptyList())
        private set
    var loading by mutableStateOf(false)
        private set
    var saving by mutableStateOf(false)
        private set

    val categories by derivedStateOf { applyCategoryOps(serverCategories, ops) }
    val todos by derivedStateOf { applyOps(server, ops, categories) }
    val unsyncedIds by derivedStateOf { ops.map { it.id }.toSet() }

    private var fetching: Job? = null
    private var syncing = false

    /** Hechos desde una notificación o el widget: al subirlos no se avisa de que «se subió lo hecho sin conexión». */
    private val quiet = mutableSetOf<String>()

    /** Las alarmas y el widget se ponen al día con cada cambio. */
    var onChange = {}

    fun init(store: LocalStore) {
        files = store
    }

    /** Al entrar se ve al instante lo último que se cargó en este teléfono. */
    fun open(id: String) {
        if (userId == id) return
        userId = id
        ops = files.loadOps(id)
        server = readCopy("todos", Todo.serializer())
        serverCategories = readCopy("categories", Category.serializer())
        tags = readCopy("tags", Tag.serializer())
        loading = server.isEmpty()
        onChange()
    }

    /** Al salir se borran las copias de la cuenta; lo pendiente de subir se conserva para cuando vuelva. */
    fun close() {
        userId?.let { id -> listOf("todos", "categories", "tags").forEach { files.delete("$it-$id.json") } }
        userId = null
        server = emptyList()
        ops = emptyList()
        serverCategories = emptyList()
        tags = emptyList()
        loading = false
        onChange()
    }

    private fun <T> readCopy(name: String, item: KSerializer<T>): List<T> =
        files.readList("$name-$userId.json", item)

    private fun <T> writeCopy(name: String, item: KSerializer<T>, list: List<T>) =
        files.writeList("$name-$userId.json", item, list)

    private fun saveServer(list: List<Todo>) {
        server = list
        writeCopy("todos", Todo.serializer(), list)
        onChange()
    }

    private fun saveCategories(list: List<Category>) {
        serverCategories = list
        writeCopy("categories", Category.serializer(), list)
    }

    private fun saveOps(list: List<TodoOp>) {
        ops = list
        userId?.let { files.saveOps(it, list) }
        onChange()
    }

    /** Si ya se están cargando, espera a esa carga en vez de empezar otra. */
    suspend fun fetch() = (fetching?.takeIf { it.isActive } ?: appScope.launch { load() }.also { fetching = it }).join()

    private suspend fun query(id: String) = supabase.from("todos").select(WITH_RELATIONS) {
        filter { eq("user_id", id) }
        order("created_at", Order.DESCENDING)
    }.decodeList<JsonObject>().map(::todoFromServer)

    // shortcut: el servidor devuelve como mucho 1000 tareas, igual que en la web; paginar si alguien pasa de ahí
    /** Todas, recién pedidas al servidor: a diferencia de `fetch`, si falla lo dice. */
    suspend fun download(): List<Todo> {
        val id = userId ?: error("Sin sesión")
        requireSession()
        return query(id)
    }

    private suspend fun load() {
        val id = userId ?: return
        try {
            requireSession()
            val rows = query(id)
            val freshCategories = supabase.from("categories").select {
                filter { eq("user_id", id) }
                order("name", Order.ASCENDING)
            }.decodeList<Category>()
            val freshTags = supabase.from("tags").select {
                filter { eq("user_id", id) }
                order("name", Order.ASCENDING)
            }.decodeList<Tag>()
            if (userId != id) return
            saveServer(rows)
            saveCategories(freshCategories)
            tags = freshTags.also { writeCopy("tags", Tag.serializer(), it) }
        } catch (e: Exception) {
            logError("No se pudieron cargar las tareas", e)
            if (isNetworkError(e)) Connectivity.retryLater() else Toasts.error("No se pudieron cargar las tareas")
        } finally {
            loading = false
        }
        sync()
    }

    suspend fun create(data: JsonObject, tags: List<Tag>): SaveResult = save(newCreate(data, tags))

    suspend fun update(id: String, updates: JsonObject, tags: List<Tag>? = null): SaveResult =
        save(TodoOp.Update(id, updates, tags))

    /** Se guarda en la bandeja sin esperar a la red: con la app cerrada, Android puede parar el proceso enseguida. */
    fun updateLater(id: String, updates: JsonObject) {
        if (todos.none { it.id == id }) return
        quiet += id
        enqueue(TodoOp.Update(id, updates))
    }

    suspend fun delete(id: String): SaveResult = save(TodoOp.Delete(id))

    suspend fun toggle(todo: Todo): SaveResult = update(
        todo.id,
        if (todo.isDone) columns("status" to Status.Pending, "completed_at" to null)
        else columns("status" to Status.Completed, "completed_at" to Instant.now()),
    )

    /** Crea la categoría o, si ya existe ese id, la cambia. */
    suspend fun saveCategory(category: Category): SaveResult = save(TodoOp.SaveCategory(category))

    suspend fun deleteCategory(id: String): SaveResult = save(TodoOp.DeleteCategory(id))

    private suspend fun save(op: TodoOp): SaveResult {
        val owner = userId ?: return SaveResult.Failed
        // Con algo de esa tarea (o su categoría) ya en la bandeja, esto va detrás: si no, al subirla pisaría lo nuevo
        if (!Connectivity.online || op.id in unsyncedIds || op.categoryId in unsyncedIds) {
            enqueue(op)
            appScope.launch { sync() }
            return SaveResult.Queued
        }
        saving = true
        return try {
            val saved = upload(op, owner)
            if (userId == owner) store(op, saved)
            SaveResult.Saved
        } catch (e: Exception) {
            logError("No se pudo guardar el cambio", e)
            when {
                userId != owner || !isRetryable(e) -> SaveResult.Failed
                else -> SaveResult.Queued.also { enqueue(op) }
            }
        } finally {
            saving = false
        }
    }

    private fun enqueue(op: TodoOp) = saveOps(
        when (op) {
            is TodoOp.Create -> ops + op
            is TodoOp.Update -> ops.withUpdate(op.id, op.updates, op.tags)
            is TodoOp.Delete -> ops.withDelete(op.id)
            is TodoOp.SaveCategory, is TodoOp.DeleteCategory -> ops.withCategory(op)
        },
    )

    /** Lo que devolvió el servidor pasa a la lista. */
    private fun store(op: TodoOp, saved: Todo?) = saveServer(
        when {
            op is TodoOp.SaveCategory || op is TodoOp.DeleteCategory -> {
                saveCategories(applyCategoryOps(serverCategories, listOf(op)))
                if (op is TodoOp.DeleteCategory) saveOps(ops.withoutCategory(op.id))
                applyOps(server, listOf(op), categories)
            }
            saved == null -> server.filter { it.id != op.id }
            server.any { it.id == saved.id } -> server.map { if (it.id == saved.id) saved else it }
            else -> listOf(saved) + server
        },
    )

    private suspend fun upload(op: TodoOp, owner: String): Todo? {
        requireSession()
        val table = supabase.from("todos")
        when (op) {
            is TodoOp.Create -> {
                // upsert: repetir una subida cuya respuesta se perdió no la duplica
                table.upsert(JsonObject(op.data + columns("id" to op.id, "user_id" to owner)))
                linkTags(op.id, op.tags)
            }
            is TodoOp.Update -> {
                table.update(op.updates) { filter { eq("id", op.id) } }
                if (op.tags != null) {
                    supabase.from("todo_tags").delete { filter { eq("todo_id", op.id) } }
                    linkTags(op.id, op.tags)
                }
            }
            is TodoOp.Delete -> {
                table.delete { filter { eq("id", op.id) } }
                return null
            }
            is TodoOp.SaveCategory -> {
                supabase.from("categories").upsert(JsonObject(AppJson.encodeToJsonElement(op.category).jsonObject + columns("user_id" to owner)))
                return null
            }
            is TodoOp.DeleteCategory -> {
                supabase.from("categories").delete { filter { eq("id", op.id) } }
                return null
            }
        }
        return todoFromServer(table.select(WITH_RELATIONS) { filter { eq("id", op.id) } }.decodeSingle<JsonObject>())
    }

    private suspend fun linkTags(todoId: String, tags: List<Tag>) {
        if (tags.isEmpty()) return
        supabase.from("todo_tags").upsert(tags.map { columns("todo_id" to todoId, "tag_id" to it.id) }) { ignoreDuplicates = true }
    }

    /** Sube en orden los cambios hechos sin conexión. Si se cae la red o caduca la sesión, se para y se reintenta. */
    suspend fun sync() {
        val owner = userId ?: return
        if (syncing || !Connectivity.online || ops.isEmpty()) return
        syncing = true
        var done = 0
        var synced = 0
        var failed = 0
        try {
            for (op in ops) {
                try {
                    val saved = upload(op, owner)
                    if (userId != owner) return
                    store(op, saved)
                    done++
                    if (!quiet.remove(op.id)) synced++
                } catch (e: Exception) {
                    logError("No se pudo subir un cambio de tareas", e)
                    if (userId != owner) break
                    if (isRetryable(e)) {
                        Connectivity.retryLater()
                        break
                    }
                    // Una tarea o categoría nueva no se descarta (se perdería); una edición que el servidor rechaza, sí
                    if (op is TodoOp.Create || op is TodoOp.SaveCategory) continue
                    failed++
                }
                saveOps(ops.afterUpload(op))
            }
        } finally {
            syncing = false
        }
        if (synced == 1) Toasts.success("Se subió el cambio que hiciste sin conexión")
        if (synced > 1) Toasts.success("Se subieron $synced cambios que hiciste sin conexión")
        if (failed > 0) {
            Toasts.error(
                if (failed == 1) "Un cambio hecho sin conexión no se pudo aplicar"
                else "$failed cambios hechos sin conexión no se pudieron aplicar",
            )
            load()
        }
        // Lo que se cambió mientras se subía
        if (done > 0) sync()
    }

    /** La etiqueta con ese nombre, creándola si no existe. */
    suspend fun tagNamed(name: String): Tag {
        tags.find { it.name.equals(name, ignoreCase = true) }?.let { return it }
        requireSession()
        val tag = supabase.from("tags").insert(columns("name" to name, "user_id" to userId)) { select() }.decodeSingle<Tag>()
        tags = (tags + tag).sortedBy { it.name.lowercase() }
        writeCopy("tags", Tag.serializer(), tags)
        return tag
    }

    private val WITH_RELATIONS = Columns.raw("*,category:categories(*),subtasks(*),tags:todo_tags(tag:tags(*))")
}
