package app.apunta.background

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.actionSendBroadcast
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.color.ColorProvider
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import app.apunta.MainActivity
import app.apunta.R
import app.apunta.data.AuthStore
import app.apunta.data.Todo
import app.apunta.data.TodosStore
import app.apunta.logic.byDueThenPriority
import app.apunta.logic.daysBetween
import app.apunta.logic.local
import app.apunta.logic.openTodosSummary
import app.apunta.logic.text
import app.apunta.ui.DarkPalette
import app.apunta.ui.LightPalette
import app.apunta.ui.Palette
import java.time.ZonedDateTime

/** Las próximas tareas en la pantalla de inicio, para marcarlas sin abrir la app. */
class TasksWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        AuthStore.ready()
        provideContent { Content() }
    }
}

class TasksWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget = TasksWidget()
}

// shortcut: un widget no puede usar Figtree, sale con la letra del sistema
private fun color(pick: Palette.() -> Color) = ColorProvider(LightPalette.pick(), DarkPalette.pick())

private fun style(pick: Palette.() -> Color, size: Int, weight: FontWeight = FontWeight.Normal) = TextStyle(color(pick), size.sp, weight)

@Composable
private fun Content() {
    val context = LocalContext.current
    val now = ZonedDateTime.now()
    val open = TodosStore.todos.filter { it.isOpen }.sortedWith(byDueThenPriority)
    Column(GlanceModifier.fillMaxSize().appWidgetBackground().cornerRadius(20.dp).background(color { surface })) {
        Row(GlanceModifier.fillMaxWidth().padding(start = 16.dp, top = 8.dp, end = 8.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(GlanceModifier.defaultWeight().clickable(actionStartActivity(MainActivity.open(context)))) {
                Text("Mis tareas", style = style({ gray900 }, 16, FontWeight.Bold))
                if (AuthStore.signedIn) Text(openTodosSummary(open, now), maxLines = 1, style = style({ gray500 }, 12))
            }
            if (AuthStore.signedIn) Box(
                GlanceModifier.size(48.dp).clickable(actionStartActivity(MainActivity.new(context))).semantics { contentDescription = "Nueva tarea" },
                Alignment.Center,
            ) {
                Box(GlanceModifier.size(36.dp).cornerRadius(18.dp).background(color { primaryStrong }), Alignment.Center) {
                    Image(ImageProvider(R.drawable.hi_plus), null, GlanceModifier.size(20.dp), colorFilter = ColorFilter.tint(ColorProvider(Color.White, Color.White)))
                }
            }
        }
        when {
            !AuthStore.signedIn -> Message("Entra en Apunta para ver tus tareas aquí.")
            open.isEmpty() -> Message("Lo tienes todo al día.")
            else -> LazyColumn(GlanceModifier.fillMaxSize()) {
                items(open, { it.id.hashCode().toLong() }) { Task(it, now) }
            }
        }
    }
}

@Composable
private fun Message(text: String) = Box(
    GlanceModifier.fillMaxSize().padding(16.dp).clickable(actionStartActivity(MainActivity.open(LocalContext.current))), Alignment.Center,
) { Text(text, style = style({ gray500 }, 14)) }

@Composable
private fun Task(todo: Todo, now: ZonedDateTime) = Row(GlanceModifier.fillMaxWidth().padding(end = 16.dp), verticalAlignment = Alignment.CenterVertically) {
    Box(
        GlanceModifier.size(48.dp).clickable(actionSendBroadcast(Alarms.completeIntent(todo.id)))
            .semantics { contentDescription = "Completar «${todo.title}»" },
        Alignment.Center,
    ) { Image(ImageProvider(R.drawable.circle), null, GlanceModifier.size(20.dp), colorFilter = ColorFilter.tint(color { gray400 })) }
    Column(GlanceModifier.defaultWeight().clickable(actionStartActivity(MainActivity.open(LocalContext.current, todo.id)))) {
        Text(todo.title, maxLines = 1, style = style({ gray900 }, 14, FontWeight.Medium))
        val due = todo.due?.local(now.zone)
        val days = due?.let { daysBetween(now, it) }
        val whenDue = when {
            due == null || days == null -> null
            days < 0 -> if (days == -1) "1 día tarde" else "${-days} días tarde"
            days == 0 -> "Hoy"
            days == 1 -> "Mañana"
            else -> due.text("EEE d MMM")
        }
        val line = listOfNotNull(whenDue, todo.category?.name).joinToString(" · ")
        if (line.isNotEmpty()) Text(
            line, maxLines = 1,
            style = style({ if (days == null || days > 0) gray500 else if (days == 0) amberInk else errorInk }, 12),
        )
    }
}
