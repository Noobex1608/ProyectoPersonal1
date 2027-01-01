package app.apunta.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import app.apunta.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import java.net.HttpURLConnection
import java.net.URL

@Serializable
data class Release(val versionCode: Int, val versionName: String, val url: String)

/** La app se descarga de la web, no de una tienda: nadie más avisa de que hay una versión nueva. */
object AppUpdate {
    private const val EVERY_MS = 60 * 60 * 1000L
    private var checkedAt = 0L
    var available by mutableStateOf<Release?>(null)
        private set

    /** «Luego»: el aviso no vuelve hasta la próxima vez que se abra la app; el enlace del perfil sigue. */
    var later by mutableStateOf(false)

    suspend fun check() {
        val now = System.currentTimeMillis()
        if (!Connectivity.online || now - checkedAt < EVERY_MS) return
        try {
            val json = withContext(Dispatchers.IO) {
                val connection = URL("${BuildConfig.WEB_URL}/android.json").openConnection() as HttpURLConnection
                connection.connectTimeout = 15_000
                connection.readTimeout = 15_000
                connection.inputStream.use { it.reader().readText() }
            }
            available = newerRelease(json, BuildConfig.VERSION_CODE)
            checkedAt = now
        } catch (e: Exception) {
            logError("No se pudo mirar si hay una versión nueva", e)
        }
    }
}

fun newerRelease(json: String, installed: Int): Release? =
    AppJson.decodeFromString<Release>(json).takeIf { it.versionCode > installed && it.url.startsWith("https://") }
