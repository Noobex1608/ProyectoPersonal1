package app.apunta.data

import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import app.apunta.logic.ExpenseOp
import app.apunta.logic.PeriodMode
import app.apunta.logic.applyExpenseOps
import app.apunta.logic.columns
import app.apunta.logic.periodAt
import app.apunta.logic.with
import app.apunta.ui.Toasts
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.query.Order
import java.time.Instant
import java.time.ZonedDateTime
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.jsonObject

/** Los gastos de la cuenta: lo del servidor desde `since`, más la bandeja de cambios sin subir. */
object ExpensesStore {
    private lateinit var files: LocalStore
    private var userId: String? = null

    private var server by mutableStateOf<List<Expense>>(emptyList())
    private var ops by mutableStateOf<List<ExpenseOp>>(emptyList())

    /** Desde cuándo se conocen los gastos; null si todavía no se ha cargado nada en este teléfono. */
    private var since by mutableStateOf<Instant?>(null)
    var saving by mutableStateOf(false)
        private set

    val expenses by derivedStateOf { applyExpenseOps(server, ops) }
    val unsyncedIds by derivedStateOf { ops.map { it.id }.toSet() }

    private var syncing = false

    private val cacheKey get() = "expenses-$userId.json"
    private val opsKey get() = "outbox-expenses-$userId.json"

    /** Este mes y el anterior: lo que necesitan el dashboard y los periodos actuales. Es lo que se guarda en el teléfono. */
    private fun recent() = periodAt(PeriodMode.Month, 0, ZonedDateTime.now()).previousStart.toInstant()

    fun init(store: LocalStore) {
        files = store
    }

    fun open(id: String) {
        if (userId == id) return
        userId = id
        server = files.readList(cacheKey, Expense.serializer())
        ops = files.readList(opsKey, ExpenseOp.serializer())
        since = if (files.read(cacheKey) != null) recent() else null
    }

    /** Lo pendiente de subir se conserva para cuando vuelva. */
    fun close() {
        if (userId != null) files.delete(cacheKey)
        userId = null
        server = emptyList()
        ops = emptyList()
        since = null
    }

    private fun saveServer(list: List<Expense>) {
        server = list
        val from = recent()
        files.writeList(cacheKey, Expense.serializer(), list.filter { it.at >= from })
    }

    private fun saveOps(list: List<ExpenseOp>) {
        ops = list
        if (list.isEmpty()) files.delete(opsKey) else files.write(opsKey, AppJson.encodeToString(list))
    }

    fun knows(from: ZonedDateTime) = since?.let { it <= from.toInstant() } == true

    suspend fun fetch() {
        load(recent(), null)
        sync()
    }

    /** Carga lo que falte para ver un periodo más antiguo. */
    suspend fun need(from: ZonedDateTime) {
        if (since == null) fetch()
        since?.takeIf { from.toInstant() < it }?.let { load(from.toInstant(), it) }
    }

    // shortcut: el servidor devuelve como mucho 1000 filas por consulta, paginar si alguien apunta más de 1000 gastos en dos meses
    private suspend fun load(from: Instant, to: Instant?) {
        val id = userId?.takeIf { Connectivity.online } ?: return
        try {
            requireSession()
            val rows = supabase.from("expenses").select {
                filter {
                    eq("user_id", id)
                    // Juntos: fuera de un `and`, la librería solo manda el primer filtro de cada columna
                    and {
                        gte("spent_at", from)
                        if (to != null) lt("spent_at", to)
                    }
                }
                order("spent_at", Order.DESCENDING)
            }.decodeList<Expense>()
            if (userId != id) return
            saveServer(server.filter { it.at < from || (to != null && it.at >= to) } + rows)
            since = since?.let { minOf(it, from) } ?: from
        } catch (e: Exception) {
            logError("No se pudieron cargar los gastos", e)
            if (isNetworkError(e)) Connectivity.retryLater() else Toasts.error("No se pudieron cargar los gastos")
        }
    }

    /** Lo crea o, si ya existe ese id, lo cambia. */
    suspend fun save(expense: Expense): SaveResult = save(ExpenseOp(expense.id, expense))

    suspend fun delete(id: String): SaveResult = save(ExpenseOp(id))

    private suspend fun save(op: ExpenseOp): SaveResult {
        val owner = userId ?: return SaveResult.Failed
        // Con ese gasto ya en la bandeja, esto va detrás: si no, al subirla pisaría lo nuevo
        if (!Connectivity.online || op.id in unsyncedIds) {
            saveOps(ops.with(op))
            appScope.launch { sync() }
            return SaveResult.Queued
        }
        saving = true
        return try {
            upload(op, owner)
            if (userId == owner) store(op)
            SaveResult.Saved
        } catch (e: Exception) {
            logError("No se pudo guardar el gasto", e)
            when {
                userId != owner || !isRetryable(e) -> SaveResult.Failed
                else -> SaveResult.Queued.also { saveOps(ops.with(op)) }
            }
        } finally {
            saving = false
        }
    }

    private fun store(op: ExpenseOp) = saveServer(applyExpenseOps(server, listOf(op)))

    private suspend fun upload(op: ExpenseOp, owner: String) {
        requireSession()
        val table = supabase.from("expenses")
        if (op.expense == null) table.delete { filter { eq("id", op.id) } }
        // upsert: repetir una subida cuya respuesta se perdió no lo duplica
        else table.upsert(JsonObject(AppJson.encodeToJsonElement(op.expense).jsonObject + columns("user_id" to owner)))
    }

    /** Sube en orden los cambios hechos sin conexión. Si se cae la red o caduca la sesión, se para y se reintenta. */
    private suspend fun sync() {
        val owner = userId ?: return
        if (syncing || !Connectivity.online || ops.isEmpty()) return
        syncing = true
        var synced = 0
        var failed = 0
        try {
            for (op in ops) {
                try {
                    upload(op, owner)
                    if (userId != owner) return
                    store(op)
                    synced++
                } catch (e: Exception) {
                    logError("No se pudo subir un gasto", e)
                    if (userId != owner) return
                    if (isRetryable(e)) {
                        Connectivity.retryLater()
                        break
                    }
                    // Un gasto apuntado no se descarta (se perdería); un borrado que el servidor rechaza, sí
                    if (op.expense != null) continue
                    failed++
                }
                // Si se cambió mientras se subía, en la bandeja hay otro más nuevo y se queda
                saveOps(ops.filter { it !== op })
            }
        } finally {
            syncing = false
        }
        if (synced == 1) Toasts.success("Se subió el cambio de gastos hecho sin conexión")
        if (synced > 1) Toasts.success("Se subieron $synced cambios de gastos hechos sin conexión")
        if (failed > 0) Toasts.error("No se pudo eliminar un gasto borrado sin conexión")
        // Lo que se cambió mientras se subía
        if (synced > 0) sync()
    }
}
