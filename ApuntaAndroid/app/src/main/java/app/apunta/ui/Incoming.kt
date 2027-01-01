package app.apunta.ui

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LifecycleResumeEffect
import app.apunta.background.Push
import app.apunta.data.TodosStore
import app.apunta.data.appScope
import app.apunta.logic.nextReminder
import kotlinx.coroutines.launch
import java.time.Instant

/** Lo que pidió una notificación, el widget, el acceso directo u otra app; espera a que haya sesión. */
sealed interface Incoming {
    data class Open(val todoId: String) : Incoming
    data object Expense : Incoming
    data object Study : Incoming
    data class Pdf(val uri: Uri) : Incoming
    data class New(val title: String = "", val description: String = "") : Incoming
}

var incoming by mutableStateOf<Incoming?>(null)

private fun Context.canNotify() = getSystemService(NotificationManager::class.java).areNotificationsEnabled()

/** Si el teléfono deja avisar y, si no, cómo pedirlo. */
@Composable
fun rememberNotifications(): Pair<Boolean, () -> Unit> {
    val context = LocalContext.current
    val activity = LocalActivity.current
    var allowed by remember { mutableStateOf(context.canNotify()) }
    LifecycleResumeEffect(Unit) {
        allowed = context.canNotify()
        appScope.launch { Push.register() }
        onPauseOrDispose {}
    }
    val openSettings = {
        context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
    }
    val launcher = rememberLauncherForActivityResult(RequestPermission()) { granted ->
        // Android ya no vuelve a preguntar tras dos negativas: solo queda Ajustes
        if (!granted && Build.VERSION.SDK_INT >= 33 && activity?.shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS) == false) openSettings()
    }
    return allowed to {
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            launcher.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else openSettings()
    }
}

/** Quien ya tenía recordatorios puestos en la web no pasaría por el formulario: se le pregunta una vez. */
@Composable
fun AskForNotificationsOnce() {
    if (Build.VERSION.SDK_INT < 33) return
    val prefs = LocalContext.current.getSharedPreferences("ui", Activity.MODE_PRIVATE)
    val context = LocalContext.current
    val launcher = rememberLauncherForActivityResult(RequestPermission()) {}
    val needed = TodosStore.todos.any { it.isOpen && nextReminder(it.reminders, it.due, Instant.now()) != null }
    LaunchedEffect(needed) {
        if (!needed || context.canNotify() || prefs.getBoolean("asked-notifications", false)) return@LaunchedEffect
        prefs.edit().putBoolean("asked-notifications", true).apply()
        launcher.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
}
