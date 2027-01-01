package app.apunta

import android.app.Application
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import androidx.glance.appwidget.updateAll
import app.apunta.background.Alarms
import app.apunta.background.Pomodoro
import app.apunta.background.Push
import app.apunta.background.SyncWorker
import app.apunta.background.TasksWidget
import app.apunta.data.AuthStore
import app.apunta.data.Connectivity
import app.apunta.data.ErrorReporter
import app.apunta.data.ExpensesStore
import app.apunta.data.LocalStore
import app.apunta.data.TelegramLink
import app.apunta.data.TodosStore
import app.apunta.data.appScope
import app.apunta.data.supabase
import app.apunta.ui.ThemeChoice
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.status.SessionStatus
import kotlinx.coroutines.launch

class ApuntaApp : Application() {
    override fun onCreate() {
        super.onCreate()
        val files = LocalStore(filesDir.resolve("apunta"))
        ErrorReporter.install(files)
        ThemeChoice.load(this)
        TelegramLink.init(files)
        TodosStore.init(files)
        ExpensesStore.init(files)
        Alarms.init(this)
        Pomodoro.init(this)
        Push.init(this)
        TodosStore.onChange = {
            Alarms.schedule()
            appScope.launch { TasksWidget().updateAll(this@ApuntaApp) }
        }
        SyncWorker.everyHour(this)
        addShortcut()
        Connectivity.start(this) {
            appScope.launch {
                ErrorReporter.flush()
                // Sin sesión vigente, se renueva ya en vez de esperar al próximo reintento; al renovarse se sincroniza
                if (supabase.auth.sessionStatus.value is SessionStatus.RefreshFailure) supabase.auth.loadFromStorage()
                else if (AuthStore.signedIn) AuthStore.refresh()
            }
        }
        AuthStore.start(files)
    }

    /** Al mantener pulsado el icono. */
    private fun addShortcut() {
        getSystemService(ShortcutManager::class.java).dynamicShortcuts = listOf(
            ShortcutInfo.Builder(this, "new").setShortLabel("Nueva tarea").setIcon(Icon.createWithResource(this, R.drawable.shortcut_new))
                .setIntent(MainActivity.new(this)).build(),
            ShortcutInfo.Builder(this, "expense").setShortLabel("Apuntar gasto").setIcon(Icon.createWithResource(this, R.drawable.shortcut_expense))
                .setIntent(MainActivity.newExpense(this)).build(),
        )
    }
}
