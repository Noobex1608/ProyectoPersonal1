package app.apunta.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import app.apunta.R
import app.apunta.data.AiError
import app.apunta.data.AiErrorKind
import app.apunta.logic.Block
import app.apunta.logic.markdownBlocks

/** La rueda de «pensando» junto a un texto. */
@Composable
fun Spinner(size: Dp = 1.rem, color: Color = colors.accentInk) =
    CircularProgressIndicator(Modifier.size(size), color = color, trackColor = color.copy(alpha = 0.2f), strokeWidth = size / 8)

/** El botón de todo lo que pide algo a la IA: petróleo, y con rueda mientras espera. */
@Composable
fun AiButton(text: String, busy: Boolean = false, modifier: Modifier = Modifier, icon: Int = R.drawable.hi_sparkles, enabled: Boolean = true, onClick: () -> Unit) {
    val shape = RoundedCornerShape(8.dp)
    Row(
        modifier.alpha(if (enabled || busy) 1f else 0.5f).heightIn(min = 2.75.rem).clip(shape).background(colors.accentWash).border(1.dp, colors.accentTint, shape)
            .clickable(enabled && !busy, role = Role.Button, onClick = onClick).padding(horizontal = 1.rem, vertical = 0.5.rem),
        Arrangement.spacedBy(0.5.rem, Alignment.CenterHorizontally), Alignment.CenterVertically,
    ) {
        if (busy) Spinner() else HeroIcon(icon, colors.accentInk, 1.125.rem)
        Text(text, color = colors.accentInk, fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
fun AiNotice(error: AiError?, modifier: Modifier = Modifier, retry: (() -> Unit)? = null) {
    if (error == null) return
    val (fill, line, ink) = when (error.kind) {
        AiErrorKind.Limit, AiErrorKind.Busy -> Triple(colors.amberWash, colors.amberTint, colors.amberInk)
        AiErrorKind.Offline -> Triple(colors.gray50, colors.gray300, colors.gray700)
        else -> Triple(colors.errorWash, colors.errorTint, colors.errorInk)
    }
    val icon = when (error.kind) {
        AiErrorKind.Limit, AiErrorKind.Busy -> R.drawable.hi_clock
        AiErrorKind.Offline -> R.drawable.hi_signal_slash
        AiErrorKind.Auth -> R.drawable.hi_lock_closed
        AiErrorKind.Other -> R.drawable.hi_exclamation_triangle
    }
    val shape = RoundedCornerShape(8.dp)
    Row(
        modifier.fillMaxWidth().background(fill, shape).border(1.dp, line, shape).padding(1.rem, 0.875.rem).semantics { liveRegion = LiveRegionMode.Polite },
        Arrangement.spacedBy(0.75.rem), Alignment.CenterVertically,
    ) {
        HeroIcon(icon, ink)
        Column(Modifier.weight(1f)) {
            Text(error.title, color = ink, fontSize = 0.9375.remSp, fontWeight = FontWeight.SemiBold)
            Text(error.text, Modifier.padding(top = 0.125.rem), color = ink, fontSize = 0.875.remSp)
        }
        if (error.retryable && retry != null) Text(
            "Reintentar",
            Modifier.clip(RoundedCornerShape(6.dp)).border(1.dp, ink, RoundedCornerShape(6.dp)).clickable(role = Role.Button, onClick = retry).padding(0.75.rem, 0.625.rem),
            color = ink, fontSize = 0.8125.remSp, fontWeight = FontWeight.SemiBold,
        )
    }
}

enum class ChipTone { Late, Soon, Later, Good }

@Composable
fun StatusChip(text: String, tone: ChipTone) {
    val (fill, ink) = when (tone) {
        ChipTone.Late -> colors.errorWash to colors.errorInk
        ChipTone.Soon -> colors.amberWash to colors.amberInk
        ChipTone.Later -> colors.surfaceMuted to colors.gray700
        ChipTone.Good -> colors.successWash to colors.successInk
    }
    Text(text, Modifier.background(fill, CircleShape).padding(0.5.rem, 0.125.rem), color = ink, fontSize = 0.75.remSp, fontWeight = FontWeight.SemiBold, maxLines = 1)
}

fun scoreTone(percentage: Int) = if (percentage >= 70) ChipTone.Good else if (percentage >= 50) ChipTone.Soon else ChipTone.Late

/** El texto de la IA: **negrita** y *cursiva*. */
@Composable
fun rich(text: String): AnnotatedString {
    val strong = SpanStyle(fontWeight = FontWeight.SemiBold, color = colors.gray900)
    return buildAnnotatedString {
        var from = 0
        for (match in Regex("\\*\\*(.+?)\\*\\*|(?<![*\\w])\\*(?!\\s)([^*\\n]+)\\*(?![*\\w])").findAll(text)) {
            append(text.substring(from, match.range.first))
            val (bold, italic) = match.destructured
            if (bold.isNotEmpty()) withStyle(strong) { append(bold) } else withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append(italic) }
            from = match.range.last + 1
        }
        append(text.substring(from))
    }
}

@Composable
fun Prose(markdown: String) = Column(verticalArrangement = Arrangement.spacedBy(0.75.rem)) {
    for (block in markdownBlocks(markdown)) when (block) {
        is Block.Heading -> Text(rich(block.text), Modifier.padding(top = 0.5.rem).semantics { heading() }, fontWeight = FontWeight.Bold)
        is Block.Bullet -> Bullet(block.text)
        is Block.Paragraph -> Text(rich(block.text), color = colors.gray700, lineHeight = 1.65.em)
    }
}

@Composable
fun Bullet(text: String) = Row(horizontalArrangement = Arrangement.spacedBy(0.625.rem)) {
    Box(Modifier.padding(top = with(LocalDensity.current) { 0.5.remSp.toDp() }).size(6.dp).background(colors.accent, CircleShape))
    Text(rich(text), color = colors.gray700, lineHeight = 1.55.em)
}

/** Barra fina que se llena de izquierda a derecha. */
@Composable
fun Bar(progress: Float, color: Color, height: Dp, modifier: Modifier = Modifier) {
    val track = colors.surfaceMuted
    val fill by animateFloatAsState(progress.coerceIn(0f, 1f))
    Canvas(modifier.fillMaxWidth().height(height).clip(CircleShape)) {
        drawRect(track)
        drawRect(color, size = Size(size.width * fill, size.height))
    }
}

/** Cifras del mismo ancho: el reloj no baila al cambiar. */
val TabularNumbers @Composable get() = LocalTextStyle.current.copy(fontFeatureSettings = "tnum")
