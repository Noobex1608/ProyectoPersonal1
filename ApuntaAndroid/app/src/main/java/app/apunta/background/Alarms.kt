package app.apunta.background

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import app.apunta.MainActivity
import app.apunta.R
import app.apunta.data.AuthStore
import app.apunta.data.Status
import app.apunta.data.Todo
import app.apunta.data.TodosStore
import app.apunta.data.appScope
import app.apunta.data.logError
import app.apunta.logic.columns
import app.apunta.logic.dueLine
import app.apunta.logic.nextReminder
import app.apunta.logic.parseReminders
import app.apunta.logic.remindersDue
import app.apunta.logic.snoozed
import app.apunta.logic.toJson
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit

private const val CHANNEL = "reminders"
private const val RING = "app.apunta.RING"
private const val COMPLETE = "app.apunta.COMPLETE"
private const val SNOOZE = "app.apunta.SNOOZE"
private val SNOOZE_FOR: Duration = Duration.ofHours(1)

/**
 * Los recordatorios suenan en el propio teléfono, sin red. Solo hay una alarma puesta: la del próximo aviso de
 * todas las tareas; al sonar se pone la siguiente.
 */
object Alarms {
    private lateinit var app: Context
    private val prefs by lazy { app.getSharedPreferences("alarms", Context.MODE_PRIVATE) }
    private val manager by lazy { app.getSystemService(AlarmManager::class.java) }
    private val notifications by lazy { app.getSystemService(NotificationManager::class.java) }

    fun init(context: Context) {
        app = context
        notifications.createNotificationChannel(NotificationChannel(CHANNEL, "Recordatorios", NotificationManager.IMPORTANCE_HIGH))
    }

    /** Tras cualquier cambio en las tareas. */
    fun schedule() {
        val open = TodosStore.todos.filter { it.isOpen }
        // Lo que se completó o borró en otro sitio ya no se recuerda
        notifications.activeNotifications.filter { n -> n.tag != null && open.none { it.id == n.tag } }.forEach { notifications.cancel(it.tag, it.id) }

        val now = Instant.now()
        val planned = prefs.getLong("planned", 0)
        // Ya tocaba y aún no ha sonado: se deja sonar
        if (planned in 1..now.toEpochMilli()) return set(planned)
        val next = open.mapNotNull { nextReminder(it.reminders, it.due, now) }.minOrNull()?.toEpochMilli() ?: 0
        prefs.edit().putLong("planned", next).putLong("since", now.toEpochMilli()).apply()
        if (next > 0) set(next) else manager.cancel(ringIntent())
    }

    /** Avisa de lo que toca, también de lo que tocaba con el teléfono apagado, y pone la siguiente alarma. */
    fun ring() {
        val now = Instant.now()
        val since = Instant.ofEpochMilli(prefs.getLong("since", now.toEpochMilli()))
        TodosStore.todos.filter { it.isOpen && remindersDue(it.reminders, it.due, since, now) }.forEach { notify(it, now) }
        prefs.edit().putLong("planned", 0).apply()
        schedule()
    }

    fun dismiss(todoId: String) = notifications.cancel(todoId, 1)

    private fun set(at: Long) {
        if (Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms()) manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ringIntent())
        // Sin permiso de alarmas exactas puede sonar unos minutos tarde
        else manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ringIntent())
    }

    private fun ringIntent() = broadcast(RING, null)

    private fun notify(todo: Todo, now: Instant) = notifications.notify(
        // Uno nuevo de la misma tarea sustituye al anterior en vez de apilarse
        todo.id, 1,
        Notification.Builder(app, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(app.getColor(R.color.accent))
            .setContentTitle(todo.title)
            .setContentText(dueLine(todo.due, now))
            .setCategory(Notification.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(app, 0, MainActivity.open(app, todo.id), FLAGS))
            .addAction(action("Completar", COMPLETE, todo.id))
            .addAction(action("Posponer 1 h", SNOOZE, todo.id))
            .build(),
    )

    private fun action(title: String, name: String, todoId: String) = Notification.Action.Builder(null, title, broadcast(name, todoId)).build()

    private fun broadcast(action: String, todoId: String?) = PendingIntent.getBroadcast(app, 0, intent(action, todoId), FLAGS)

    /** El id va en los datos y no en un extra: Android reutiliza el aviso anterior si solo cambian los extras. */
    private fun intent(action: String, todoId: String?) =
        Intent(app, ReminderReceiver::class.java).setAction(action).setData(todoId?.let { Uri.fromParts("apunta", it, null) })

    fun completeIntent(todoId: String) = intent(COMPLETE, todoId)

    private const val FLAGS = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
}

/** Completar desde una notificación o el widget: se guarda ya en el teléfono y se sube en cuanto haya red. */
private fun completeTodo(context: Context, id: String) {
    Alarms.dismiss(id)
    TodosStore.updateLater(id, columns("status" to Status.Completed, "completed_at" to Instant.now()))
    SyncWorker.now(context)
}

private fun snoozeTodo(context: Context, id: String) {
    Alarms.dismiss(id)
    val todo = TodosStore.todos.find { it.id == id } ?: return
    val now = Instant.now()
    val until = (now + SNOOZE_FOR).truncatedTo(ChronoUnit.MINUTES)
    TodosStore.updateLater(id, columns("reminders" to parseReminders(todo.reminders).snoozed(until, todo.due, now).toJson()))
    SyncWorker.now(context)
}

/** La alarma, los botones del aviso y del widget, y lo que borra las alarmas: reiniciar, actualizar la app o cambiar la hora. */
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync()
        appScope.launch {
            try {
                AuthStore.ready()
                val id = intent.data?.schemeSpecificPart
                when (intent.action) {
                    COMPLETE -> id?.let { completeTodo(context, it) }
                    SNOOZE -> id?.let { snoozeTodo(context, it) }
                    else -> Alarms.ring()
                }
            } catch (e: Exception) {
                logError("Recordatorio", e)
            } finally {
                pending.finish()
            }
        }
    }
}
