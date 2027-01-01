package app.apunta.ui

import androidx.annotation.DrawableRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import app.apunta.R

@Composable
fun HeroIcon(@DrawableRes id: Int, tint: Color, size: Dp = 1.25.rem, modifier: Modifier = Modifier) =
    Icon(painterResource(id), null, modifier.size(size), tint)

/** Solo un icono: el área que se toca es de 48dp aunque el dibujo sea pequeño. */
@Composable
fun IconButton(@DrawableRes id: Int, label: String, tint: Color, size: Dp = 1.25.rem, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) =
    Box(
        modifier.size(48.dp).alpha(if (enabled) 1f else 0.35f).clip(RoundedCornerShape(8.dp)).clickable(enabled, onClickLabel = label, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label },
        Alignment.Center,
    ) { HeroIcon(id, tint, size) }

enum class ButtonKind { Primary, Secondary, Ghost, Danger, Muted }

@Composable
fun AppButton(
    text: String,
    kind: ButtonKind,
    modifier: Modifier = Modifier,
    @DrawableRes icon: Int? = null,
    enabled: Boolean = true,
    fontSize: TextUnit = 0.875.remSp,
    minHeight: Dp = 2.5.rem,
    padding: PaddingValues = PaddingValues(horizontal = 1.rem),
    onClick: () -> Unit,
) {
    val (fill, ink, line) = when (kind) {
        ButtonKind.Primary -> Triple(colors.primaryStrong, Color.White, colors.primaryStrong)
        ButtonKind.Secondary -> Triple(colors.surface, colors.gray900, colors.gray300)
        ButtonKind.Ghost -> Triple(Color.Transparent, colors.gray700, Color.Transparent)
        ButtonKind.Danger -> Triple(colors.errorDeep, Color.White, colors.errorDeep)
        ButtonKind.Muted -> Triple(colors.surfaceMuted, colors.gray700, colors.surfaceMuted)
    }
    val shape = RoundedCornerShape(8.dp)
    Row(
        modifier.alpha(if (enabled) 1f else 0.55f).heightIn(min = minHeight).clip(shape).background(fill)
            .border(BorderStroke(1.dp, line), shape)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick).padding(padding),
        Arrangement.spacedBy(0.5.rem, Alignment.CenterHorizontally),
        Alignment.CenterVertically,
    ) {
        icon?.let { HeroIcon(it, ink, 1.125.rem) }
        Text(text, color = ink, fontSize = fontSize, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

@Composable
fun LinkText(text: String, modifier: Modifier = Modifier, weight: FontWeight = FontWeight.SemiBold, fontSize: TextUnit = 1.remSp, color: Color = colors.accentInk, enabled: Boolean = true, onClick: () -> Unit) =
    Text(
        text, modifier.alpha(if (enabled) 1f else 0.55f).clip(RoundedCornerShape(4.dp)).clickable(enabled, role = Role.Button, onClick = onClick).padding(vertical = 0.5.rem, horizontal = 2.dp),
        color = color, fontWeight = weight, fontSize = fontSize,
    )

/** El campo de texto de la web: borde fino y, al enfocarlo, un halo petróleo. Sin `border`, va dentro de otro marco. */
@Composable
fun AppTextField(
    value: String,
    onChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    placeholder: String = "",
    enabled: Boolean = true,
    border: Boolean = true,
    radius: Dp = 8.dp,
    fontSize: TextUnit = 1.remSp,
    padding: PaddingValues = PaddingValues(horizontal = 0.875.rem, vertical = 0.8125.rem),
    weight: FontWeight? = null,
    minLines: Int = 1,
    singleLine: Boolean = true,
    keyboard: KeyboardOptions = KeyboardOptions.Default,
    actions: KeyboardActions = KeyboardActions.Default,
    transformation: VisualTransformation = VisualTransformation.None,
    leading: @Composable () -> Unit = {},
) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    BasicTextField(
        value, onChange,
        modifier.semantics { contentDescription = label }.then(if (border) Modifier.field(focused, enabled, radius) else Modifier),
        enabled = enabled,
        textStyle = LocalTextStyle.current.copy(fontSize = fontSize, color = colors.gray900, fontWeight = weight),
        singleLine = singleLine,
        minLines = minLines,
        keyboardOptions = keyboard,
        keyboardActions = actions,
        visualTransformation = transformation,
        interactionSource = interaction,
        cursorBrush = SolidColor(colors.accent),
    ) { input ->
        Row(Modifier.padding(padding), verticalAlignment = Alignment.CenterVertically) {
            leading()
            Box(Modifier.weight(1f)) {
                if (value.isEmpty()) Text(placeholder, color = colors.gray500, fontSize = fontSize, fontWeight = weight, maxLines = 1)
                input()
            }
        }
    }
}

@Composable
fun Modifier.halo(focused: Boolean, radius: Dp): Modifier {
    val color = colors.accentWash
    return drawBehind {
        if (!focused) return@drawBehind
        val out = 3.dp.toPx()
        drawRoundRect(color, Offset(-out, -out), Size(size.width + 2 * out, size.height + 2 * out), CornerRadius(radius.toPx() + out))
    }
}

/** Marco de un campo. El halo de foco se dibuja fuera, sin mover nada. */
@Composable
fun Modifier.field(focused: Boolean, enabled: Boolean = true, radius: Dp = 8.dp): Modifier {
    val shape = RoundedCornerShape(radius)
    return halo(focused, radius)
        .background(if (enabled) colors.surface else colors.surfaceMuted, shape)
        .border(1.dp, if (focused) colors.accent else colors.gray300, shape)
}

@Composable
fun SelectField(
    value: String,
    options: List<String>,
    label: String,
    modifier: Modifier = Modifier,
    border: Boolean = true,
    fontSize: TextUnit = 1.remSp,
    color: Color = colors.gray900,
    padding: PaddingValues = PaddingValues(0.75.rem),
    onSelect: (Int) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    Box(modifier) {
        Row(
            Modifier.then(if (border) Modifier.fillMaxWidth().field(open, radius = 6.dp) else Modifier)
                .clickable(onClickLabel = "Cambiar", role = Role.DropdownList) { open = true }
                .semantics { contentDescription = label }.padding(padding),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(value, if (border) Modifier.weight(1f) else Modifier, fontSize = fontSize, color = color, maxLines = 1)
            HeroIcon(R.drawable.hi_chevron_down, colors.gray500, 1.rem, Modifier.padding(start = 0.25.rem))
        }
        DropdownMenu(open, { open = false }, containerColor = colors.surface) {
            options.forEachIndexed { index, option ->
                DropdownMenuItem(
                    { Text(option, fontFamily = Figtree, fontWeight = if (option == value) FontWeight.SemiBold else FontWeight.Normal) },
                    onClick = { open = false; onSelect(index) },
                )
            }
        }
    }
}

/** Opciones en una fila, con la elegida en relieve: pestañas, lista o mes, y los plazos del dashboard. */
@Composable
fun <T> Segmented(
    options: List<T>, current: T, label: (T) -> String, modifier: Modifier = Modifier, fontSize: TextUnit = 0.875.remSp,
    count: ((T) -> Int)? = null, leading: @Composable (T, Color) -> Unit = { _, _ -> }, onSelect: (T) -> Unit,
) = Row(
    modifier.fillMaxWidth().background(colors.surfaceMuted, RoundedCornerShape(8.dp)).padding(0.25.rem), Arrangement.spacedBy(0.25.rem),
) {
    for (option in options) {
        val active = option == current
        val shape = RoundedCornerShape(6.dp)
        val ink = if (active) colors.accentInk else colors.gray700
        Row(
            Modifier.weight(1f).then(if (active) Modifier.shadow(1.dp, shape).background(colors.surface) else Modifier).clip(shape)
                .clickable(role = Role.Tab) { onSelect(option) }.semantics { selected = active }.heightIn(min = 2.25.rem).padding(horizontal = 0.25.rem),
            Arrangement.spacedBy(0.375.rem, Alignment.CenterHorizontally), Alignment.CenterVertically,
        ) {
            leading(option, ink)
            Text(label(option), fontSize = fontSize, fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium, color = ink, maxLines = 1)
            count?.let { Text("${it(option)}", fontSize = 0.75.remSp, color = if (active) colors.accentInk else colors.gray500) }
        }
    }
}

/** Ventana modal con el velo de la web. Lleva sus propios avisos: los de la pantalla quedan debajo. */
@Composable
fun Modal(scrim: Color, maxWidth: Dp, onClose: () -> Unit, content: @Composable () -> Unit) {
    Dialog(onClose, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        // El velo es el de abajo: sin quitar el del sistema, se suman
        val window = (LocalView.current.parent as DialogWindowProvider).window
        SideEffect { window.setDimAmount(0f) }
        Box(
            Modifier.fillMaxSize().background(scrim)
                .clickable(remember { MutableInteractionSource() }, null, onClickLabel = "Cerrar", onClick = onClose)
                .systemBarsPadding().imePadding().padding(1.rem),
            Alignment.Center,
        ) {
            Box(
                Modifier.widthIn(max = maxWidth).fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(colors.surface)
                    // Tocar dentro no cierra
                    .clickable(remember { MutableInteractionSource() }, null, enabled = false) {},
            ) { content() }
            ToastHost(Modifier.align(Alignment.TopCenter))
        }
    }
}

@Composable
fun ConfirmDialog(title: String, text: String, confirm: String, subject: String? = null, onCancel: () -> Unit, onConfirm: () -> Unit) =
    Modal(Color(0x801A1C1D), 420.dp, onCancel) {
        Column(Modifier.padding(1.5.rem)) {
            Text(title, Modifier.semantics { heading() }, fontSize = 1.25.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.2.em)
            subject?.let { Text("«$it»", Modifier.padding(top = 0.5.rem), color = colors.gray700, fontWeight = FontWeight.SemiBold) }
            Text(text, Modifier.padding(top = 0.5.rem), color = colors.gray500, fontSize = 0.875.remSp)
            Row(Modifier.fillMaxWidth().padding(top = 1.5.rem), Arrangement.spacedBy(0.5.rem, Alignment.End)) {
                AppButton("Cancelar", ButtonKind.Ghost, onClick = onCancel)
                AppButton(confirm, ButtonKind.Danger, onClick = onConfirm)
            }
        }
    }
