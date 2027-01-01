package app.apunta.ui

import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import app.apunta.R
import app.apunta.background.Pomodoro
import app.apunta.data.AppUpdate
import app.apunta.data.AuthStore
import app.apunta.data.Connectivity
import app.apunta.data.Expense
import app.apunta.data.Release
import app.apunta.data.TelegramLink
import app.apunta.data.appScope
import app.apunta.data.logError
import kotlinx.coroutines.launch

@Composable
fun Root() {
    Box(Modifier.fillMaxSize().background(colors.gray50)) {
        when {
            AuthStore.loading -> Unit
            AuthStore.signedIn && AuthStore.recovery == null -> SignedIn()
            else -> AuthScreens()
        }
        ToastHost(Modifier.align(Alignment.TopCenter))
    }
}

private enum class Section(val label: String, val icon: Int) {
    Dashboard("Dashboard", R.drawable.hi_chart_bar),
    Tasks("Tareas", R.drawable.hi_check_circle),
    Study("Modo Estudio", R.drawable.hi_academic_cap),
    Expenses("Gastos", R.drawable.hi_banknotes),
    Categories("Categorías", R.drawable.hi_folder),
    Profile("Perfil", R.drawable.hi_user_circle),
}

@Composable
private fun SignedIn() {
    var menuOpen by remember { mutableStateOf(false) }
    // Las secciones visitadas, la actual al final: Atrás vuelve a la anterior y desde la primera sale de la app
    var visited by rememberSaveable { mutableStateOf(arrayListOf(Section.Dashboard).apply {
        // Vuelta desde Telegram con la app cerrada por el sistema: a donde estaba
        if (TelegramLink.active() != null) add(Section.Profile)
    }) }
    var categoryFilter by rememberSaveable { mutableStateOf<String?>(null) }
    val current = visited.last()
    fun go(section: Section, category: String? = null) {
        menuOpen = false
        categoryFilter = category
        visited = ArrayList(visited - section + section)
    }
    BackHandler(visited.size > 1) { visited = ArrayList(visited.dropLast(1)) }
    BackHandler(menuOpen) { menuOpen = false }
    AskForNotificationsOnce()
    // Cada pantalla abre lo suyo de lo que llega de fuera
    LaunchedEffect(incoming) {
        when (incoming) {
            null -> Unit
            Incoming.Expense -> go(Section.Expenses)
            Incoming.Study, is Incoming.Pdf -> go(Section.Study)
            is Incoming.New, is Incoming.Open -> go(Section.Tasks)
        }
    }
    KeepScreenOn(Pomodoro.cycle.running)
    Column(Modifier.fillMaxSize()) {
        NavBar(menuOpen) { menuOpen = !menuOpen }
        Box(Modifier.weight(1f)) {
            when (current) {
                Section.Dashboard -> DashboardScreen({ go(Section.Tasks) }, { go(Section.Expenses) }) { go(Section.Study) }
                Section.Expenses -> ExpensesScreen()
                Section.Tasks -> TodosScreen(categoryFilter) { categoryFilter = null }
                Section.Study -> StudyScreen()
                Section.Categories -> CategoriesScreen { go(Section.Tasks, it) }
                Section.Profile -> ProfileScreen { go(Section.Expenses) }
            }
            // Tocar fuera cierra el menú
            if (menuOpen) Box(Modifier.fillMaxSize().clickable(remember { MutableInteractionSource() }, null, onClickLabel = "Cerrar el menú") { menuOpen = false })
            this@Column.AnimatedVisibility(menuOpen, enter = fadeIn() + expandVertically(), exit = fadeOut() + shrinkVertically()) {
                Menu(current, { go(it) }) { menuOpen = false }
            }
        }
        // Con el teclado abierto no queda sitio
        val typing = WindowInsets.ime.getBottom(LocalDensity.current) > 0
        val dock = Pomodoro.cycle.started && current != Section.Study
        val update = AppUpdate.available?.takeIf { !AppUpdate.later }
        if (!typing && (dock || update != null)) Column(Modifier.navigationBarsPadding()) {
            update?.let { UpdateBar(it) }
            if (dock) PomodoroDock { go(Section.Study) }
        }
    }
}

@Composable
private fun UpdateBar(release: Release) {
    val context = LocalContext.current
    Row(
        Modifier.padding(0.75.rem).fillMaxWidth().shadow(6.dp, RoundedCornerShape(12.dp)).background(colors.snackbar, RoundedCornerShape(12.dp))
            .padding(start = 1.rem, top = 0.5.rem, end = 0.5.rem, bottom = 0.5.rem).semantics { liveRegion = LiveRegionMode.Polite },
        Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically,
    ) {
        Text("Hay una versión nueva de Apunta.", Modifier.weight(1f), color = Color.White, fontSize = 0.875.remSp, fontWeight = FontWeight.Medium, lineHeight = 1.35.em)
        LinkText("Luego", fontSize = 0.875.remSp, color = Color.White) { AppUpdate.later = true }
        AppButton("Descargar", ButtonKind.Primary) { context.downloadUpdate(release) }
    }
}

/** El navegador la descarga y Android pregunta si se instala encima: los datos se quedan. */
fun Context.downloadUpdate(release: Release) {
    if (!openLink(release.url)) Toasts.error("No hay ningún navegador con el que descargarla.")
}

@Composable
private fun NavBar(menuOpen: Boolean, toggle: () -> Unit) {
    Column(Modifier.shadow(2.dp).background(colors.surface).statusBarsPadding()) {
        Row(
            Modifier.fillMaxWidth().padding(start = 1.rem, end = 0.375.rem).heightIn(min = 4.75.rem),
            Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically,
        ) {
            Image(painterResource(R.drawable.brand_mark), null, Modifier.size(1.75.rem))
            Text("Apunta", Modifier.weight(1f), fontSize = 1.125.remSp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.015).em)
            IconButton(
                if (menuOpen) R.drawable.hi_x_mark else R.drawable.hi_bars_3,
                if (menuOpen) "Cerrar el menú" else "Abrir el menú", colors.gray900, 1.75.rem, onClick = toggle,
            )
        }
        AnimatedVisibility(!Connectivity.online) {
            Row(
                Modifier.fillMaxWidth().background(colors.snackbar).padding(1.rem, 0.4375.rem).semantics { liveRegion = LiveRegionMode.Polite },
                Arrangement.spacedBy(0.5.rem, Alignment.CenterHorizontally), Alignment.CenterVertically,
            ) {
                HeroIcon(R.drawable.hi_signal_slash, Color.White, 1.rem)
                Text("Sin conexión: ves lo último que se cargó.", color = Color.White, fontSize = 0.8125.remSp, fontWeight = FontWeight.Medium, lineHeight = 1.35.em)
            }
        }
    }
}

@Composable
private fun Menu(current: Section, go: (Section) -> Unit, close: () -> Unit) {
    Column(Modifier.fillMaxWidth().shadow(4.dp).background(colors.surface).padding(1.rem)) {
        for (section in Section.entries) {
            val active = section == current
            MenuItem(
                section.label, section.icon, if (active) colors.accentInk else colors.gray500,
                if (active) Modifier.background(colors.accentWash, RoundedCornerShape(8.dp)).semantics { selected = true } else Modifier,
            ) { go(section) }
        }
        HorizontalDivider(Modifier.padding(top = 0.5.rem), color = colors.line)
        MenuItem("Cerrar sesión", R.drawable.hi_arrow_right_on_rectangle, colors.errorDeep) {
            close()
            appScope.launch {
                try {
                    AuthStore.signOut()
                    Toasts.success("Sesión cerrada exitosamente")
                } catch (e: Exception) {
                    logError("No se pudo cerrar la sesión", e)
                    Toasts.error("Error al cerrar sesión")
                }
            }
        }
    }
}

@Composable
private fun MenuItem(text: String, icon: Int, ink: Color, modifier: Modifier = Modifier, onClick: () -> Unit) = Row(
    modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = onClick).heightIn(min = 44.dp).padding(horizontal = 0.75.rem),
    Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically,
) {
    HeroIcon(icon, ink)
    Text(text, color = ink, fontSize = 0.875.remSp, fontWeight = FontWeight.Medium)
}
