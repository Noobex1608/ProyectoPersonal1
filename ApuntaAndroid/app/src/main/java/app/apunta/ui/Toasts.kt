package app.apunta.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import app.apunta.R
import app.apunta.data.appScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** `spoken`: lo que oye un lector de pantalla antes del mensaje, ya que el color y el icono no se leen. */
enum class ToastType(val spoken: String, val icon: Int, val millis: Long) {
    Success("Hecho", R.drawable.hi_check_circle, 3500),
    Info("Aviso", R.drawable.hi_information_circle, 4000),
    Error("Error", R.drawable.hi_exclamation_circle, 6000),
}

/** Los avisos de la app. Son globales: también avisa la sincronización, que no pertenece a ninguna pantalla. */
object Toasts {
    class Toast(val message: String, val type: ToastType) {
        var timer: Job? = null
    }

    private const val MAX_VISIBLE = 4
    val visible = mutableStateListOf<Toast>()

    fun success(message: String) = show(message, ToastType.Success)
    fun info(message: String) = show(message, ToastType.Info)
    fun error(message: String) = show(message, ToastType.Error)

    private fun show(message: String, type: ToastType) {
        // El mismo aviso repetido no se apila: se reinicia el que ya está
        val toast = visible.find { it.message == message && it.type == type }
            ?: Toast(message, type).also { visible += it }
        toast.timer?.cancel()
        toast.timer = appScope.launch {
            delay(type.millis)
            visible -= toast
        }
        if (visible.size > MAX_VISIBLE) dismiss(visible.first())
    }

    fun dismiss(toast: Toast) {
        toast.timer?.cancel()
        visible -= toast
    }
}

@Composable
fun ToastHost(modifier: Modifier = Modifier) {
    Column(
        modifier.statusBarsPadding().padding(horizontal = 0.75.rem, vertical = 0.5.rem).widthIn(max = 380.dp),
        verticalArrangement = Arrangement.spacedBy(0.5.rem),
    ) {
        for (toast in Toasts.visible) key(toast) {
            val shown = remember { MutableTransitionState(false).apply { targetState = true } }
            AnimatedVisibility(shown, enter = fadeIn() + slideInVertically { -it / 4 }) { ToastCard(toast) }
        }
    }
}

@Composable
private fun ToastCard(toast: Toasts.Toast) {
    val (ink, wash, line) = when (toast.type) {
        ToastType.Success -> Triple(colors.successInk, colors.successWash, colors.successTint)
        ToastType.Error -> Triple(colors.errorInk, colors.errorWash, colors.errorTint)
        ToastType.Info -> Triple(colors.gray700, colors.surfaceMuted, colors.line)
    }
    val shape = RoundedCornerShape(12.dp)
    Row(
        Modifier.fillMaxWidth().shadow(8.dp, shape).background(colors.surface, shape).border(1.dp, line, shape)
            .padding(start = 0.75.rem, top = 0.625.rem, bottom = 0.625.rem),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(2.25.rem).background(wash, CircleShape), Alignment.Center) { HeroIcon(toast.type.icon, ink, 1.25.rem) }
        Text(
            toast.message,
            Modifier.weight(1f).padding(start = 0.75.rem).semantics {
                liveRegion = LiveRegionMode.Polite
                contentDescription = "${toast.type.spoken}: ${toast.message}"
            },
            fontSize = 0.875.remSp, lineHeight = 1.4.em,
        )
        IconButton(R.drawable.hi_x_mark, "Cerrar aviso", colors.gray500, 1.125.rem) { Toasts.dismiss(toast) }
    }
}
