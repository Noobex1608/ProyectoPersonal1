package app.apunta.background

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import app.apunta.MainActivity
import app.apunta.R
import app.apunta.data.AppJson
import app.apunta.logic.PomodoroCycle
import app.apunta.logic.clock
import app.apunta.logic.phaseNotice

private const val RUNNING_CHANNEL = "pomodoro"
private const val END_CHANNEL = "pomodoro-end"
private const val RUNNING_ID = 2
private const val END_ID = 3
private const val END = "app.apunta.POMODORO_END"
private const val TOGGLE = "app.apunta.POMODORO_TOGGLE"

/**
 * El Pomodoro de toda la app. No necesita un servicio encendido: la notificación lleva la cuenta atrás ella sola y el
 * final lo avisa una alarma, así que sigue aunque el sistema cierre la app.
 */
object Pomodoro {
    private lateinit var app: Context
    private val prefs by lazy { app.getSharedPreferences("pomodoro", Context.MODE_PRIVATE) }
    private val notifications by lazy { app.getSystemService(NotificationManager::class.java) }
    private val alarms by lazy { app.getSystemService(AlarmManager::class.java) }

    var cycle by mutableStateOf(PomodoroCycle())
        private set

    fun init(context: Context) {
        app = context
        notifications.createNotificationChannel(NotificationChannel(RUNNING_CHANNEL, "Pomodoro en marcha", NotificationManager.IMPORTANCE_LOW))
        notifications.createNotificationChannel(NotificationChannel(END_CHANNEL, "Fin de cada bloque", NotificationManager.IMPORTANCE_HIGH))
        cycle = prefs.getString("cycle", null)?.let { runCatching { AppJson.decodeFromString<PomodoroCycle>(it) }.getOrNull() } ?: return
    }

    fun toggle() {
        val now = System.currentTimeMillis()
        // Si acababa de llegar a cero, no se pausa: se pasa de fase
        if (cycle.isOver(now)) return check()
        notifications.cancel(END_ID)
        set(if (cycle.running) cycle.paused(now) else cycle.started(now))
    }

    fun study(label: String) {
        notifications.cancel(END_ID)
        set((if (cycle.isBreak) cycle.reset() else cycle).copy(label = label).started(System.currentTimeMillis()))
    }

    fun setLabel(label: String?) = set(cycle.copy(label = label))

    fun skip() {
        notifications.cancel(END_ID)
        set(cycle.next())
    }

    fun reset() {
        notifications.cancel(END_ID)
        set(cycle.reset())
    }

    /** Al cerrar sesión: el nombre de la tarea es de la cuenta. */
    fun clear() {
        notifications.cancel(END_ID)
        set(PomodoroCycle())
    }

    /** Pasa de fase si llegó a cero. Lo llaman la alarma y la pantalla; la segunda ya no encuentra nada que hacer. */
    fun check() {
        if (!cycle.isOver(System.currentTimeMillis())) return
        set(cycle.next())
        notifications.notify(
            END_ID,
            builder(END_CHANNEL).setContentTitle(phaseNotice(cycle.phase)).setContentText(cycle.label).setAutoCancel(true)
                .setCategory(Notification.CATEGORY_ALARM).addAction(action(if (cycle.isBreak) "Empezar el descanso" else "Empezar a estudiar")).build(),
        )
    }

    /** Las alarmas se borran al reiniciar el teléfono o actualizar la app. */
    fun restore() {
        check()
        if (cycle.running) set(cycle)
    }

    private fun set(next: PomodoroCycle) {
        cycle = next
        prefs.edit().putString("cycle", AppJson.encodeToString(PomodoroCycle.serializer(), next)).apply()
        val end = next.endsAt
        if (end == null) alarms.cancel(broadcast(END))
        else if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, broadcast(END))
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, broadcast(END))

        if (!next.started) return notifications.cancel(RUNNING_ID)
        val phase = if (next.isBreak) next.phase.label else "${next.phase.label} · bloque ${next.block} de 4"
        val builder = builder(RUNNING_CHANNEL).setContentText(next.label).setOngoing(end != null).setOnlyAlertOnce(true).setCategory(Notification.CATEGORY_STOPWATCH)
        if (end != null) {
            // Si la alarma se retrasara, la cuenta no se queda en negativo a la vista
            builder.setContentTitle(phase).setWhen(end).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
                .setTimeoutAfter(end - System.currentTimeMillis() + 60_000)
        } else builder.setContentTitle("En pausa · quedan ${clock(next.remaining)}").setShowWhen(false)
        notifications.notify(RUNNING_ID, builder.addAction(action(if (end != null) "Pausar" else "Reanudar")).build())
    }

    private fun builder(channel: String) = Notification.Builder(app, channel).setSmallIcon(R.drawable.ic_notification).setColor(app.getColor(R.color.accent))
        .setContentIntent(PendingIntent.getActivity(app, 0, MainActivity.study(app), FLAGS))

    private fun action(title: String) = Notification.Action.Builder(null, title, broadcast(TOGGLE)).build()

    private fun broadcast(action: String) = PendingIntent.getBroadcast(app, 0, Intent(app, PomodoroReceiver::class.java).setAction(action), FLAGS)

    private const val FLAGS = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
}

class PomodoroReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = when (intent.action) {
        TOGGLE -> Pomodoro.toggle()
        END -> Pomodoro.check()
        else -> Pomodoro.restore()
    }
}
