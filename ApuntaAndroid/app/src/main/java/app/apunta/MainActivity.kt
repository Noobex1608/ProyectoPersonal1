package app.apunta

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import app.apunta.data.AppUpdate
import app.apunta.data.AuthStore
import app.apunta.data.appScope
import app.apunta.logic.sharedToTodo
import app.apunta.ui.ApuntaTheme
import app.apunta.ui.Incoming
import app.apunta.ui.Root
import app.apunta.ui.incoming
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        // Al girar la pantalla, o al volver desde «Recientes», ya se atendió
        if (savedInstanceState == null && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) receive(intent)
        setContent { ApuntaTheme { Root() } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        receive(intent)
    }

    override fun onStart() {
        super.onStart()
        // Lo que se cambió en la web o por Telegram mientras la app estaba detrás
        if (AuthStore.signedIn) appScope.launch { AuthStore.refresh() }
        appScope.launch { AppUpdate.check() }
    }

    private fun receive(intent: Intent) {
        when (intent.action) {
            Intent.ACTION_VIEW -> intent.data?.takeIf { it.path == "/reset-password" }?.let { AuthStore.openRecovery(it.getQueryParameter("token_hash")) }
            Intent.ACTION_SEND -> if (intent.type == "application/pdf") {
                @Suppress("DEPRECATION")
                incoming = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)?.let { Incoming.Pdf(it) }
            } else {
                val shared = sharedToTodo(intent.getStringExtra(Intent.EXTRA_SUBJECT), intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString())
                incoming = shared?.let { (title, description) -> Incoming.New(title, description) } ?: Incoming.New()
            }
            NEW -> incoming = Incoming.New()
            EXPENSE -> incoming = Incoming.Expense
            STUDY -> incoming = Incoming.Study
            OPEN -> incoming = intent.data?.let { Incoming.Open(it.schemeSpecificPart) }
        }
    }

    companion object {
        private const val NEW = "app.apunta.NEW"
        private const val EXPENSE = "app.apunta.EXPENSE"
        private const val OPEN = "app.apunta.OPEN"
        private const val STUDY = "app.apunta.STUDY"

        private fun intent(context: Context, action: String) =
            Intent(context, MainActivity::class.java).setAction(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        fun new(context: Context) = intent(context, NEW)

        fun newExpense(context: Context) = intent(context, EXPENSE)

        fun study(context: Context) = intent(context, STUDY)

        fun open(context: Context, todoId: String? = null) = intent(context, OPEN).setData(todoId?.let { Uri.fromParts("apunta", it, null) })
    }
}
