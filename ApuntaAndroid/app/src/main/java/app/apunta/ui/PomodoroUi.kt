package app.apunta.ui

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import app.apunta.R
import app.apunta.background.Pomodoro
import app.apunta.data.Todo
import app.apunta.logic.clock
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Los segundos que faltan, al día mientras corre. */
@Composable
private fun secondsLeft(): Int {
    val cycle = Pomodoro.cycle
    val now by produceState(System.currentTimeMillis(), cycle) {
        value = System.currentTimeMillis()
        while (cycle.running) {
            delay(1000 - (System.currentTimeMillis() - (cycle.endsAt ?: 0)).mod(1000L))
            value = System.currentTimeMillis()
            Pomodoro.check()
        }
    }
    return cycle.left(now)
}

/** Al empezar se pide permiso para avisar del final; si no se da, el Pomodoro funciona igual con la app delante. */
@Composable
private fun rememberAskToNotify(): () -> Unit {
    val context = LocalContext.current
    val launcher = rememberLauncherForActivityResult(RequestPermission()) {}
    return {
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            launcher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }
}

@Composable
fun KeepScreenOn(on: Boolean) {
    val view = LocalView.current
    DisposableEffect(on) {
        view.keepScreenOn = on
        onDispose { view.keepScreenOn = false }
    }
}

@Composable
fun StudyPomodoro(label: String?) {
    val cycle = Pomodoro.cycle
    val left = secondsLeft()
    val ask = rememberAskToNotify()
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(0.75.rem), Alignment.CenterVertically) {
        Column(Modifier.semantics(mergeDescendants = true) {}) {
            val phase = if (cycle.running || !cycle.started) cycle.phase.label else "En pausa"
            Text(if (cycle.isBreak) phase else "$phase · bloque ${cycle.block} de 4", fontSize = 0.75.remSp, fontWeight = FontWeight.SemiBold, color = if (cycle.isBreak) colors.successInk else colors.accentInk)
            Text(clock(left), fontSize = 1.5.remSp, fontWeight = FontWeight.Bold, letterSpacing = (-0.02).em, lineHeight = 1.2.em, style = TabularNumbers)
        }
        Column(Modifier.weight(1f).clearAndSetSemantics {}, Arrangement.spacedBy(0.375.rem)) {
            Bar(1 - left.toFloat() / cycle.phase.seconds, if (cycle.isBreak) colors.successStrong else colors.primary, 6.dp)
            Row(horizontalArrangement = Arrangement.spacedBy(0.25.rem)) {
                for (n in 1..4) Box(
                    Modifier.weight(1f).height(4.dp).background(
                        if (n <= cycle.completed) colors.primaryStrong else if (!cycle.isBreak && n == cycle.completed + 1) colors.accentTint else colors.surfaceMuted, CircleShape,
                    ),
                )
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            AppButton(if (cycle.running) "Pausar" else if (cycle.started) "Reanudar" else "Iniciar", ButtonKind.Primary, icon = if (cycle.running) R.drawable.hi_pause else R.drawable.hi_play, padding = PaddingValues(horizontal = 0.75.rem)) {
                if (!cycle.running) {
                    ask()
                    Pomodoro.setLabel(label)
                }
                Pomodoro.toggle()
            }
            IconButton(R.drawable.hi_forward, if (cycle.isBreak) "Saltar el descanso" else "Terminar el bloque", colors.gray600, 1.125.rem, Modifier.width(2.5.rem)) { Pomodoro.skip() }
            IconButton(R.drawable.hi_arrow_path, "Reiniciar el ciclo", colors.gray600, 1.125.rem, Modifier.width(2.5.rem), enabled = cycle.started || cycle.completed > 0) { Pomodoro.reset() }
        }
    }
}

/** La barra del resto de pantallas mientras hay un Pomodoro empezado. */
@Composable
fun PomodoroDock(modifier: Modifier = Modifier, open: () -> Unit) {
    val cycle = Pomodoro.cycle
    val left = secondsLeft()
    val shape = RoundedCornerShape(12.dp)
    Column(modifier.padding(0.75.rem).shadow(6.dp, shape).clip(shape).background(colors.surface).border(1.dp, colors.line, shape)) {
        Row(Modifier.padding(start = 1.rem, end = 0.5.rem, top = 0.5.rem, bottom = 0.5.rem), Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically) {
            Row(
                Modifier.weight(1f).clip(RoundedCornerShape(6.dp)).clickable(onClickLabel = "Volver a la mesa de estudio", role = Role.Button, onClick = open),
                Arrangement.spacedBy(0.75.rem), Alignment.CenterVertically,
            ) {
                Text(clock(left), fontSize = 1.5.remSp, fontWeight = FontWeight.Bold, color = if (cycle.running) colors.gray900 else colors.gray600, style = TabularNumbers)
                Column {
                    val phase = if (cycle.running) cycle.phase.label else "En pausa"
                    Text(if (cycle.isBreak) phase else "$phase · ${cycle.block} de 4", fontSize = 0.75.remSp, fontWeight = FontWeight.SemiBold, color = if (cycle.isBreak) colors.successInk else colors.accentInk)
                    cycle.label?.let { Text(it, fontSize = 0.75.remSp, color = colors.gray600, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                }
            }
            Box(Modifier.clip(RoundedCornerShape(8.dp)).background(colors.primaryStrong)) {
                IconButton(if (cycle.running) R.drawable.hi_pause else R.drawable.hi_play, if (cycle.running) "Pausar pomodoro" else "Reanudar pomodoro", Color.White, 1.125.rem, Modifier.size(44.dp)) { Pomodoro.toggle() }
            }
        }
        Bar(1 - left.toFloat() / cycle.phase.seconds, if (cycle.isBreak) colors.successStrong else colors.primary, 3.dp)
    }
}

/** «Estudiar 25 min» en la tarjeta de lo siguiente. */
@Composable
fun StudyButton(todo: Todo, openStudy: () -> Unit) {
    val ask = rememberAskToNotify()
    val cycle = Pomodoro.cycle
    if (cycle.running && !cycle.isBreak) {
        val left = secondsLeft()
        AppButton("Pomodoro en marcha · ${clock(left)}", ButtonKind.Secondary, Modifier.fillMaxWidth(), R.drawable.hi_clock, fontSize = 0.9375.remSp, minHeight = 2.75.rem, onClick = openStudy)
    } else AppButton("Estudiar 25 min", ButtonKind.Primary, Modifier.fillMaxWidth(), R.drawable.hi_play, fontSize = 0.9375.remSp, minHeight = 2.75.rem) {
        ask()
        Pomodoro.study(todo.title)
    }
}
