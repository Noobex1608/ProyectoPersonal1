package app.apunta.data

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import app.apunta.BuildConfig
import app.apunta.logic.authErrorText
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.status.SessionStatus
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.exceptions.HttpRequestException
import io.github.jan.supabase.exceptions.RestException
import io.github.jan.supabase.functions.Functions
import io.github.jan.supabase.functions.functions
import io.github.jan.supabase.postgrest.Postgrest
import io.github.jan.supabase.storage.Storage
import io.ktor.client.plugins.timeout
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.contentType
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.IOException

const val OFFLINE_QUEUED = "Sin conexión: el cambio queda en el teléfono y se subirá al volver la red"
const val OFFLINE_QUEUED_NEW = "Sin conexión: la tarea queda en el teléfono y se subirá al volver la red"
private const val TAG = "Apunta"

/** El estado de la app vive en el hilo principal; las esperas de red no lo bloquean. */
val appScope = CoroutineScope(
    SupervisorJob() + Dispatchers.Main.immediate + CoroutineExceptionHandler { _, e ->
        logError("Error sin capturar", e)
        ErrorReporter.report(e, "scope")
    },
)

fun logError(what: String, error: Throwable) {
    Log.e(TAG, what, error)
}

val supabase by lazy {
    createSupabaseClient(BuildConfig.SUPABASE_URL, BuildConfig.SUPABASE_ANON_KEY) {
        install(Auth)
        install(Postgrest)
        install(Functions)
        install(Storage)
    }
}

object Connectivity {
    var online by mutableStateOf(true)
        private set
    private var onBack = {}
    private var retry: Job? = null

    fun start(context: Context, onBack: () -> Unit) {
        this.onBack = onBack
        val manager = context.getSystemService(ConnectivityManager::class.java)
        online = manager.getNetworkCapabilities(manager.activeNetwork)
            ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
        manager.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) = update(true)
            override fun onLost(network: Network) = update(false)
            private fun update(value: Boolean) {
                appScope.launch(Dispatchers.Main) {
                    online = value
                    // También al pasar de datos a wifi: lo que iba por la red anterior se perdió
                    if (value) onBack()
                }
            }
        })
    }

    /** Falló algo con la red puesta (un cambio de antena, el servidor): se repite en un rato. */
    fun retryLater() {
        if (!online || retry?.isActive == true) return
        retry = appScope.launch {
            delay(15_000)
            appScope.launch { onBack() }
        }
    }
}

fun isNetworkError(error: Throwable) =
    !Connectivity.online || error is IOException || error is HttpRequestException

/** Solo lo que dijo el servidor: `message` lleva además la URL, y «/token» o «/factors» confundirían las reglas. */
val Throwable.reason get() = (this as? RestException)?.let { it.description ?: it.error } ?: message.orEmpty()

/** Fallos tras los que conviene parar y reintentar más tarde sin perder nada. */
fun isRetryable(error: Throwable) = isNetworkError(error) ||
    (error as? RestException)?.statusCode == 401 ||
    Regex("sesi[oó]n expirada|jwt", RegexOption.IGNORE_CASE).containsMatchIn(error.reason)

fun authErrorMessage(error: Throwable, fallback: String = "Algo salió mal. Inténtalo de nuevo."): String =
    if (isNetworkError(error)) "Sin conexión. Revisa tu internet e inténtalo de nuevo."
    else authErrorText(error.reason, (error as? RestException)?.statusCode, fallback)

/**
 * Espera a tener una sesión vigente. Sin ella la consulta saldría como anónima y RLS devolvería una lista
 * vacía en vez de un error, que borraría la copia guardada.
 */
suspend fun requireSession() {
    suspend fun settled(millis: Long) =
        withTimeoutOrNull(millis) { supabase.auth.sessionStatus.first { it !is SessionStatus.Initializing } }
    // Al pasar a segundo plano la librería suelta la sesión y no la retoma hasta volver a la pantalla
    val status = settled(3_000) ?: supabase.auth.loadFromStorage().let { settled(10_000) }
    if (status !is SessionStatus.Authenticated) throw IOException("Sesión sin renovar")
}

suspend fun callFunction(name: String, body: JsonObject = JsonObject(emptyMap()), timeout: Long = 60_000): JsonObject {
    requireSession()
    val response = supabase.functions.invoke(name) {
        // Más que una consulta: espera al campus o borra todo lo de una cuenta
        timeout { requestTimeoutMillis = timeout; socketTimeoutMillis = timeout }
        contentType(ContentType.Application.Json)
        setBody(body.toString())
    }
    return AppJson.parseToJsonElement(response.bodyAsText()).jsonObject
}

/** El motivo que da una función nuestra, `{"error": "…"}`; null si falló por otra cosa. */
fun functionError(error: Throwable): String? =
    runCatching { AppJson.parseToJsonElement(error.reason).jsonObject["error"]?.jsonPrimitive?.contentOrNull }.getOrNull()
