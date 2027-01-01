package app.apunta.ui

import androidx.annotation.DrawableRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import app.apunta.R
import kotlinx.coroutines.launch

/** En la base de datos se guarda la clave; las categorías antiguas pueden tener un emoji, que se muestra tal cual. */
class CategoryIconOption(val key: String, val name: String, val icon: Int)

val CATEGORY_ICONS = listOf(
    CategoryIconOption("academic-cap", "Estudios", R.drawable.hi_academic_cap),
    CategoryIconOption("book-open", "Lectura", R.drawable.hi_book_open),
    CategoryIconOption("pencil", "Escritura", R.drawable.hi_pencil),
    CategoryIconOption("calculator", "Matemáticas", R.drawable.hi_calculator),
    CategoryIconOption("variable", "Fórmulas", R.drawable.hi_variable),
    CategoryIconOption("beaker", "Ciencias", R.drawable.hi_beaker),
    CategoryIconOption("light-bulb", "Ideas", R.drawable.hi_light_bulb),
    CategoryIconOption("globe", "Geografía", R.drawable.hi_globe_europe_africa),
    CategoryIconOption("language", "Idiomas", R.drawable.hi_language),
    CategoryIconOption("code-bracket", "Programación", R.drawable.hi_code_bracket),
    CategoryIconOption("computer-desktop", "Informática", R.drawable.hi_computer_desktop),
    CategoryIconOption("paint-brush", "Arte", R.drawable.hi_paint_brush),
    CategoryIconOption("musical-note", "Música", R.drawable.hi_musical_note),
    CategoryIconOption("camera", "Fotografía", R.drawable.hi_camera),
    CategoryIconOption("scale", "Derecho", R.drawable.hi_scale),
    CategoryIconOption("banknotes", "Economía", R.drawable.hi_banknotes),
    CategoryIconOption("briefcase", "Trabajo", R.drawable.hi_briefcase),
    CategoryIconOption("users", "Grupo", R.drawable.hi_users),
    CategoryIconOption("home", "Casa", R.drawable.hi_home),
    CategoryIconOption("heart", "Salud", R.drawable.hi_heart),
    CategoryIconOption("trophy", "Deporte", R.drawable.hi_trophy),
    CategoryIconOption("shopping-cart", "Compras", R.drawable.hi_shopping_cart),
    CategoryIconOption("rocket-launch", "Proyectos", R.drawable.hi_rocket_launch),
)

/** Como `color-mix(in srgb, …)` de la web. */
private fun mix(color: Color, base: Color, part: Float) = Color(
    color.red * part + base.red * (1 - part), color.green * part + base.green * (1 - part), color.blue * part + base.blue * (1 - part),
)

fun initial(name: String) = name.trim().take(1).uppercase().ifEmpty { "A" }

/** El color va como tinte suave de fondo y, oscurecido, en lo que lleva dentro. */
@Composable
private fun Tile(color: String?, size: Dp, radius: Dp, content: @Composable (Color) -> Unit) {
    val base = categoryColor(color)
    Box(Modifier.size(size).background(mix(base, colors.surface, 0.16f), RoundedCornerShape(radius)).clearAndSetSemantics {}, Alignment.Center) {
        content(mix(base, colors.tileInk, 0.62f))
    }
}

@Composable
fun IconTile(@DrawableRes icon: Int, color: String, size: Dp) = Tile(color, size, 10.dp) { HeroIcon(icon, it, size / 2) }

/** Con el icono de la categoría, su emoji o su inicial. */
@Composable
fun CategoryTile(icon: String?, name: String, color: String?, size: Dp, radius: Dp = 12.dp) = Tile(color, size, radius) { ink ->
    val known = CATEGORY_ICONS.find { it.key == icon }
    if (known != null) HeroIcon(known.icon, ink, size * 0.55f)
    else Text(icon ?: initial(name), color = ink, fontSize = (size.value / 2).sp, fontWeight = FontWeight.Bold, lineHeight = 1.em, maxLines = 1)
}
