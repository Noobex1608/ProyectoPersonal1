package app.apunta.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import app.apunta.logic.MoodleEvent
import app.apunta.logic.columns
import app.apunta.logic.isAssignment
import app.apunta.logic.toRow
import app.apunta.ui.Toasts
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import io.github.jan.supabase.postgrest.query.filter.FilterOperator
import io.github.jan.supabase.postgrest.rpc
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonPrimitive
import java.security.SecureRandom
import java.time.Instant

@Serializable
data class PendingLink(val code: String, val expiresAt: Long)

/**
 * La vinculación de Telegram en curso. Se guarda en el teléfono: al pasar a Telegram el sistema puede cerrar
 * la app, y al volver hay que retomarla donde estaba.
 */
object TelegramLink {
    private const val TTL = 10 * 60 * 1000L
    private lateinit var files: LocalStore
    private var pending by mutableStateOf<PendingLink?>(null)

    private fun key(id: String) = "telegram-link-$id.json"

    fun init(store: LocalStore) {
        files = store
    }

    fun open(id: String) {
        pending = files.read(key(id))?.let { runCatching { AppJson.decodeFromString<PendingLink>(it) }.getOrNull() }
    }

    fun clear(id: String) {
        pending = null
        files.delete(key(id))
    }

    fun active(now: Long = System.currentTimeMillis()) = pending?.takeIf { it.expiresAt > now }

    /** El código de un solo uso en vigor o uno nuevo. Nunca el id del usuario: quien lo supiera podría vincular su Telegram. */
    suspend fun code(): PendingLink {
        active()?.let { return it }
        val id = AuthStore.userId ?: error("Sin sesión")
        requireSession()
        val link = PendingLink((100_000 + SecureRandom().nextInt(900_000)).toString(), System.currentTimeMillis() + TTL)
        supabase.from("telegram_link_codes")
            .insert(columns("user_id" to id, "code" to link.code, "expires_at" to Instant.ofEpochMilli(link.expiresAt)))
        if (AuthStore.userId == id) {
            pending = link
            files.write(key(id), AppJson.encodeToString(PendingLink.serializer(), link))
        }
        return link
    }
}

data class MoodleResult(val added: Int = 0, val skipped: Int = 0, val error: String? = null)

/** La importación de entregas del calendario de Moodle; el resultado se ve mientras la app siga abierta. */
object Moodle {
    var syncing by mutableStateOf(false)
        private set
    var lastSync by mutableStateOf<Instant?>(null)
        private set
    var result by mutableStateOf<MoodleResult?>(null)
        private set

    fun reset() {
        lastSync = null
        result = null
    }

    suspend fun sync() {
        val id = AuthStore.userId ?: return
        val url = AuthStore.profile?.moodleUrl ?: return
        if (syncing) return
        syncing = true
        try {
            val events = callFunction("sync-moodle", columns("icalUrl" to url))["events"] ?: error("No se recibieron datos del calendario")
            val now = Instant.now()
            val found = AppJson.decodeFromJsonElement<List<MoodleEvent>>(events).filter { it.isAssignment(now) }.distinctBy { it.uid }
            val known = supabase.from("todos").select(Columns.list("moodle_uid")) {
                filter {
                    eq("user_id", id)
                    filterNot("moodle_uid", FilterOperator.IS, null)
                }
            }.decodeList<JsonObject>().mapNotNull { it["moodle_uid"]?.jsonPrimitive?.contentOrNull }.toSet()
            val new = found.filter { it.uid !in known }
            if (new.isNotEmpty()) supabase.from("todos").insert(new.map { it.toRow(id, now) })
            if (AuthStore.userId != id) return
            lastSync = now
            result = MoodleResult(new.size, found.size - new.size)
            when {
                new.isNotEmpty() -> Toasts.success("${new.size} ${if (new.size == 1) "tarea importada" else "tareas importadas"} desde Moodle")
                found.isNotEmpty() -> Toasts.info("No hay tareas nuevas (${found.size} ya existían)")
                else -> Toasts.info("No se encontraron tareas para importar")
            }
            TodosStore.fetch()
        } catch (e: Exception) {
            logError("No se pudo sincronizar con Moodle", e)
            if (AuthStore.userId != id) return
            result = MoodleResult(error = if (isNetworkError(e)) "Revisa tu conexión e inténtalo de nuevo." else functionError(e).orEmpty())
            Toasts.error("Error al sincronizar con Moodle")
        } finally {
            syncing = false
        }
    }
}

/** El enlace privado del calendario suscribible: solo existe si se crea. */
object CalendarFeed {
    suspend fun token(): String? {
        requireSession()
        return supabase.from("calendar_feeds").select(Columns.list("token")).decodeSingleOrNull<JsonObject>()?.get("token")?.jsonPrimitive?.contentOrNull
    }

    /** Uno nuevo; el anterior deja de funcionar. */
    suspend fun create(): String {
        requireSession()
        return supabase.postgrest.rpc("rotate_calendar_token").decodeAs<String>()
    }

    suspend fun disable() {
        requireSession()
        supabase.postgrest.rpc("disable_calendar_feed")
    }
}

/** Todos los gastos de la cuenta, no solo los que se guardan en el teléfono. El servidor da como mucho 1000 por consulta. */
suspend fun allExpenses(): List<Expense> {
    val id = AuthStore.userId ?: error("Sin sesión")
    requireSession()
    return buildList {
        do {
            val page = supabase.from("expenses").select {
                filter { eq("user_id", id) }
                order("spent_at", Order.DESCENDING)
                // Con la misma hora, sin un segundo criterio una fila podría salir en dos páginas
                order("id", Order.ASCENDING)
                range(size.toLong(), size + 999L)
            }.decodeList<Expense>()
            addAll(page)
        } while (page.size == 1000)
    }
}
