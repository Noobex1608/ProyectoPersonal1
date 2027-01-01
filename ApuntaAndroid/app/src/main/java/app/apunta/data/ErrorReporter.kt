package app.apunta.data

import android.os.Build
import app.apunta.BuildConfig
import io.github.jan.supabase.postgrest.from
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class ErrorReport(
    val message: String,
    val stack: String,
    val source: String,
    val url: String,
    @SerialName("app_version") val appVersion: String,
    @SerialName("user_agent") val userAgent: String,
    val online: Boolean,
    val standalone: Boolean = true,
)

/**
 * Lo que falla sin que nadie lo capture se guarda en `client_errors`, como en la web. Un cierre inesperado no deja
 * tiempo para mandarlo: queda en un archivo y se manda al volver a abrir la app.
 */
object ErrorReporter {
    private const val KEY = "errors.json"
    private const val MAX = 10
    private lateinit var files: LocalStore
    private var flushing = false

    fun install(store: LocalStore) {
        files = store
        val system = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            runCatching { save(error, "crash") }
            system?.uncaughtException(thread, error)
        }
    }

    fun report(error: Throwable, source: String) {
        if (save(error, source)) appScope.launch { flush() }
    }

    private fun read() = files.readList(KEY, ErrorReport.serializer())

    @Synchronized
    private fun save(error: Throwable, source: String): Boolean {
        if (BuildConfig.DEBUG || isNetworkError(error)) return false
        val queue = read()
        val report = buildReport(error, source)
        if (queue.size >= MAX || queue.any { it.message == report.message }) return false
        return files.writeList(KEY, ErrorReport.serializer(), queue + report).isSuccess
    }

    suspend fun flush() {
        if (flushing || !Connectivity.online) return
        flushing = true
        try {
            while (true) {
                val next = read().firstOrNull() ?: break
                supabase.from("client_errors").insert(next)
                drop(next)
            }
        } catch (e: Exception) {
            logError("No se pudo mandar el informe de errores", e)
            // Lo que el servidor rechaza no se vuelve a intentar
            if (!isRetryable(e)) read().firstOrNull()?.let(::drop)
        } finally {
            flushing = false
        }
    }

    @Synchronized
    private fun drop(report: ErrorReport) {
        files.writeList(KEY, ErrorReport.serializer(), read() - report)
    }
}

/** Sin el texto completo de los errores del servidor: lleva la dirección y las cabeceras de la petición. */
fun buildReport(error: Throwable, source: String) = ErrorReport(
    message = "${error.javaClass.name}: ${error.reason}".take(1000),
    stack = generateSequence(error) { it.cause }.take(5).joinToString("\n") { "${it.javaClass.name}\n" + it.stackTrace.joinToString("\n") { frame -> "  at $frame" } }.take(4000),
    source = source,
    url = "android",
    appVersion = "android ${BuildConfig.VERSION_NAME}",
    userAgent = "Android ${Build.VERSION.RELEASE}; ${Build.MANUFACTURER} ${Build.MODEL}".take(300),
    online = Connectivity.online,
)
