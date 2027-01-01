package app.apunta.background

import android.app.NotificationManager
import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import app.apunta.data.AuthStore
import app.apunta.data.Connectivity
import app.apunta.data.TodosStore
import app.apunta.data.appScope
import app.apunta.data.logError
import app.apunta.data.requireSession
import app.apunta.data.supabase
import com.google.android.gms.tasks.Tasks
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import io.github.jan.supabase.postgrest.postgrest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Este teléfono como destino de los avisos del servidor (`device_tokens`), por Firebase. */
object Push {
    private lateinit var app: Context
    private val prefs by lazy { app.getSharedPreferences("push", Context.MODE_PRIVATE) }
    private var checkedFor: String? = null

    /** Los avisos de la cuenta abierta llegan a este teléfono. */
    var on by mutableStateOf(false)
        private set

    fun init(context: Context) {
        app = context
        on = prefs.getBoolean("on", false)
    }

    private fun save(value: Boolean) {
        on = value
        prefs.edit().putBoolean("on", value).apply()
    }

    suspend fun register() {
        val user = AuthStore.userId ?: return
        // El servidor da por avisada una tarea cuando la entrega: sin permiso para mostrarla, se perdería
        if (!app.getSystemService(NotificationManager::class.java).areNotificationsEnabled()) return forget()
        if (checkedFor == user || !AuthStore.signedIn || !Connectivity.online) return
        try {
            val token = withContext(Dispatchers.IO) { Tasks.await(FirebaseMessaging.getInstance().token) }
            requireSession()
            if (AuthStore.userId != user) return
            supabase.postgrest.rpc("register_device_token", buildJsonObject { put("device_token", token) })
            checkedFor = user
            save(true)
        } catch (e: Exception) {
            // También en los teléfonos sin los servicios de Google
            logError("No se pudo registrar el teléfono para los avisos", e)
        }
    }

    /** Sin token, Firebase rechaza el siguiente envío y el servidor lo borra de su lista. */
    fun forget() {
        checkedFor = null
        if (!on) return
        save(false)
        FirebaseMessaging.getInstance().deleteToken().addOnFailureListener { logError("No se pudo dar de baja el teléfono", it) }
    }

    fun tokenChanged() {
        checkedFor = null
        appScope.launch {
            AuthStore.ready()
            register()
        }
    }
}

class PushService : FirebaseMessagingService() {
    override fun onNewToken(token: String) = Push.tokenChanged()

    override fun onMessageReceived(message: RemoteMessage) = runBlocking(Dispatchers.Main) {
        // Algo cambió en la web o por Telegram: el widget y las alarmas se ponen al día
        if ("sync" in message.data) return@runBlocking SyncWorker.now(this@PushService)
        AuthStore.ready()
        val id = message.data["todo_id"] ?: return@runBlocking
        // De otra cuenta que usó este teléfono, o de una tarea ya hecha aquí y sin subir
        if (!AuthStore.signedIn || message.data["user_id"] != AuthStore.userId) return@runBlocking
        if (TodosStore.todos.find { it.id == id }?.isOpen == false) return@runBlocking
        Alarms.notify(id, message.data["title"].orEmpty(), message.data["body"].orEmpty())
        // Si se apuntó en otro sitio, aún no está aquí y los botones del aviso la necesitan
        SyncWorker.now(this@PushService)
    }
}
