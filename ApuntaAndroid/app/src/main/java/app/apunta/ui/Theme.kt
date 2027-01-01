package app.apunta.ui

import android.app.UiModeManager
import android.content.Context
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.LocalActivity
import androidx.activity.enableEdgeToEdge
import androidx.annotation.DrawableRes
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.text.selection.LocalTextSelectionColors
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import app.apunta.R

/** En el móvil la web usa 14px por rem: las medidas de sus estilos se copian tal cual. */
val Number.rem get() = (toFloat() * 14).dp
val Number.remSp get() = (toFloat() * 14).sp

/** Los colores de ListaTareas/src/style.css, con los mismos nombres. */
data class Palette(
    val surface: Color,
    val line: Color,
    val surfaceMuted: Color,
    val gray50: Color,
    val gray300: Color,
    val gray400: Color,
    val gray500: Color,
    val gray600: Color,
    val gray700: Color,
    val gray800: Color,
    val gray900: Color,
    val accent: Color,
    val accentInk: Color,
    val accentWash: Color,
    val accentTint: Color,
    val successInk: Color,
    val successWash: Color,
    val successTint: Color,
    val errorInk: Color,
    val errorWash: Color,
    val errorTint: Color,
    val amberInk: Color,
    val amberWash: Color,
    val amberTint: Color,
    val snackbar: Color,
    val sandyTint: Color,
    /** Hacia dónde se oscurece (o aclara) el color de una categoría para leerse sobre su tinte. */
    val tileInk: Color,
    val primary: Color = Color(0xFFF06543),
    val primaryStrong: Color = Color(0xFFC2421F),
    val success: Color = Color(0xFF10B981),
    val successStrong: Color = Color(0xFF047857),
    val errorDeep: Color = Color(0xFFDC2626),
    val accentStrong: Color = Color(0xFF4E7D82),
    val amber: Color = Color(0xFFF59E0B),
)

val LightPalette = Palette(
    surface = Color(0xFFFFFFFF), line = Color(0xFFE9E4DC), surfaceMuted = Color(0xFFF2EFE9),
    gray50 = Color(0xFFFAF8F5), gray300 = Color(0xFFD6D1C8), gray400 = Color(0xFF9CA3AF), gray500 = Color(0xFF6B7280),
    gray600 = Color(0xFF4B5563), gray700 = Color(0xFF374151), gray800 = Color(0xFF313638), gray900 = Color(0xFF1A1C1D),
    accent = Color(0xFF4E7D82), accentInk = Color(0xFF3D6569), accentWash = Color(0xFFECF3F3), accentTint = Color(0xFFD3E3E4),
    successInk = Color(0xFF065F46), successWash = Color(0xFFF0FDF4), successTint = Color(0xFFA7F3D0),
    errorInk = Color(0xFF991B1B), errorWash = Color(0xFFFEE2E2), errorTint = Color(0xFFFECACA),
    amberInk = Color(0xFF92400E), amberWash = Color(0xFFFEF3C7), amberTint = Color(0xFFFDE68A),
    snackbar = Color(0xFF1A1C1D), sandyTint = Color(0xFFFAD6B4), tileInk = Color.Black,
)

val DarkPalette = Palette(
    surface = Color(0xFF1D1F21), line = Color(0xFF303437), surfaceMuted = Color(0xFF25282B),
    gray50 = Color(0xFF131416), gray300 = Color(0xFF3D4246), gray400 = Color(0xFF6C7278), gray500 = Color(0xFF969CA3),
    gray600 = Color(0xFFB0B5BB), gray700 = Color(0xFFC9CDD2), gray800 = Color(0xFFDCDFE2), gray900 = Color(0xFFF0F1F2),
    accent = Color(0xFF7FA9AE), accentInk = Color(0xFFA9CBCF), accentWash = Color(0xFF1C2829), accentTint = Color(0xFF2E4446),
    successInk = Color(0xFF6EE7B7), successWash = Color(0xFF11291F), successTint = Color(0xFF1F5A43),
    errorInk = Color(0xFFFCA5A5), errorWash = Color(0xFF3A1A1A), errorTint = Color(0xFF6B2A2A),
    amberInk = Color(0xFFFCD34D), amberWash = Color(0xFF332A12), amberTint = Color(0xFF6B5418),
    snackbar = Color(0xFF2E3236), sandyTint = Color(0xFF5A3D22), tileInk = Color.White,
)

private val LocalPalette = staticCompositionLocalOf { LightPalette }
val colors: Palette @Composable get() = LocalPalette.current

@OptIn(ExperimentalTextApi::class)
val Figtree = FontFamily(
    listOf(400, 500, 600, 700).map {
        Font(R.font.figtree, FontWeight(it), variationSettings = FontVariation.Settings(FontVariation.weight(it)))
    },
)

/** Claro, oscuro o el del sistema. Se guarda en el teléfono, no en la cuenta. */
enum class ThemeChoice(val label: String, @DrawableRes val icon: Int) {
    Light("Claro", R.drawable.hi_sun),
    Dark("Oscuro", R.drawable.hi_moon),
    Auto("Automático", R.drawable.hi_computer_desktop);

    companion object {
        private const val KEY = "theme"
        var current by mutableStateOf(Auto)
            private set

        private fun prefs(context: Context) = context.getSharedPreferences("ui", Context.MODE_PRIVATE)

        fun load(context: Context) {
            current = entries.find { it.name == prefs(context).getString(KEY, null) } ?: Auto
        }

        fun choose(context: Context, choice: ThemeChoice) {
            current = choice
            prefs(context).edit().putString(KEY, choice.name).apply()
            // El sistema pinta la ventana antes que la app: sin decírselo, al abrirla se vería un destello del otro tema
            if (Build.VERSION.SDK_INT >= 31) context.getSystemService(UiModeManager::class.java).setApplicationNightMode(
                when (choice) {
                    Light -> UiModeManager.MODE_NIGHT_NO
                    Dark -> UiModeManager.MODE_NIGHT_YES
                    Auto -> UiModeManager.MODE_NIGHT_AUTO
                },
            )
        }
    }
}

@Composable
fun isDark() = when (ThemeChoice.current) {
    ThemeChoice.Light -> false
    ThemeChoice.Dark -> true
    ThemeChoice.Auto -> isSystemInDarkTheme()
}

@Composable
fun ApuntaTheme(content: @Composable () -> Unit) {
    val dark = isDark()
    // Los iconos de las barras del sistema, del color que se lea sobre la app
    val activity = LocalActivity.current as? ComponentActivity
    LaunchedEffect(dark) {
        activity?.enableEdgeToEdge(
            SystemBarStyle.auto(Color.Transparent.toArgb(), Color.Transparent.toArgb()) { dark },
            SystemBarStyle.auto(0xE6FFFFFF.toInt(), 0x801B1B1B.toInt()) { dark },
        )
    }
    val palette = if (dark) DarkPalette else LightPalette
    // Material solo pone los menús, las ondas al tocar y la selección de texto
    val scheme = (if (dark) darkColorScheme() else lightColorScheme()).copy(
        primary = palette.accent,
        surface = palette.surface,
        surfaceContainer = palette.surface,
        onSurface = palette.gray900,
    )
    MaterialTheme(colorScheme = scheme) {
        CompositionLocalProvider(
            LocalPalette provides palette,
            LocalTextSelectionColors provides TextSelectionColors(palette.accent, palette.accent.copy(alpha = 0.3f)),
            LocalTextStyle provides TextStyle(
                fontFamily = Figtree, fontSize = 1.remSp, lineHeight = 1.5.em, color = palette.gray900,
            ),
            content = content,
        )
    }
}
