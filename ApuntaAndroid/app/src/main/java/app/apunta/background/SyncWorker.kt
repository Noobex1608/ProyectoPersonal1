package app.apunta.background

import android.content.Context
import androidx.glance.appwidget.updateAll
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import app.apunta.data.AuthStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

/**
 * Con la app cerrada: sube lo pendiente y trae lo que se apuntó en la web o por Telegram, para que sus
 * recordatorios también suenen aquí.
 */
class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.Main) {
        AuthStore.ready()
        if (!AuthStore.signedIn) return@withContext Result.success()
        AuthStore.refresh()
        // Aunque no haya cambios: «Hoy» y los días que faltan cambian solos
        TasksWidget().updateAll(applicationContext)
        if (!AuthStore.hasUnsynced || runAttemptCount >= 5) Result.success() else Result.retry()
    }

    companion object {
        private val online = Constraints(requiredNetworkType = NetworkType.CONNECTED)

        fun now(context: Context) {
            WorkManager.getInstance(context).enqueueUniqueWork(
                "sync-now", ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<SyncWorker>().setConstraints(online).build(),
            )
        }

        // shortcut: lo nuevo de la web tarda hasta una hora en llegar con la app cerrada; para menos, mandarlo por Firebase
        fun everyHour(context: Context) {
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                "sync", ExistingPeriodicWorkPolicy.KEEP, PeriodicWorkRequestBuilder<SyncWorker>(1, TimeUnit.HOURS).setConstraints(online).build(),
            )
        }
    }
}
