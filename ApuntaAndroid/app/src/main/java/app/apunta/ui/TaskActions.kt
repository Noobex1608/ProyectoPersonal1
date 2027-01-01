package app.apunta.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import app.apunta.data.OFFLINE_QUEUED
import app.apunta.data.SaveResult
import app.apunta.data.Todo
import app.apunta.data.TodosStore
import app.apunta.data.appScope
import java.time.ZonedDateTime
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Lo que trae ya escrito una tarea nueva: lo compartido desde otra app, o el día elegido en el mes. */
data class Draft(val title: String = "", val description: String = "", val due: String? = null) : java.io.Serializable

class TaskActions(
    val create: (Draft) -> Unit,
    /** Recibe el id. */
    val edit: (String) -> Unit,
    val toggle: (Todo) -> Unit,
    /** Recibe el id; pregunta antes. */
    val delete: (String) -> Unit,
)

/** Valor de `form` para una tarea nueva; si no, es el id de la que se edita. */
private const val NEW = "new"

/** Crear, editar, completar y borrar tareas, con sus ventanas: lo mismo en la lista, el mes y el dashboard. */
@Composable
fun rememberTaskActions(): TaskActions {
    var form by rememberSaveable { mutableStateOf<String?>(null) }
    var draft by rememberSaveable { mutableStateOf(Draft()) }
    var draftCount by rememberSaveable { mutableStateOf(0) }
    var deleting by rememberSaveable { mutableStateOf<String?>(null) }
    val haptics = LocalHapticFeedback.current
    val todos = TodosStore.todos

    form?.let { id ->
        val todo = todos.find { it.id == id }
        // La tarea que se editaba ya no está: se borró en otro sitio
        if (id == NEW || todo != null) key(id, draftCount) { TodoForm(todo, draft) { form = null } } else form = null
    }

    deleting?.let { id ->
        ConfirmDialog(
            "¿Eliminar esta tarea?", "Se borrará con sus subtareas. No se puede deshacer.", "Eliminar",
            subject = todos.find { it.id == id }?.title, onCancel = { deleting = null },
        ) {
            deleting = null
            appScope.launch { report(TodosStore.delete(id), "Tarea eliminada", "No se pudo eliminar la tarea") }
        }
    }

    return remember(haptics) {
        TaskActions(
            create = {
                draft = it
                draftCount++
                form = NEW
            },
            edit = { form = it },
            toggle = { todo ->
                if (!todo.isDone) haptics.performHapticFeedback(HapticFeedbackType.Confirm)
                appScope.launch {
                    report(TodosStore.toggle(todo), if (todo.isDone) "Tarea pendiente de nuevo" else "Tarea completada", "No se pudo actualizar la tarea")
                }
            },
            delete = { deleting = it },
        )
    }
}

fun report(result: SaveResult, saved: String, failed: String, queued: String = OFFLINE_QUEUED) = when (result) {
    SaveResult.Saved -> Toasts.success(saved)
    SaveResult.Queued -> Toasts.info(queued)
    SaveResult.Failed -> Toasts.error(failed)
}

/** «Hoy» y las cuentas atrás cambian con la app abierta. */
@Composable
fun rememberNow(): ZonedDateTime {
    val now by produceState(ZonedDateTime.now()) { while (true) { delay(60_000); value = ZonedDateTime.now() } }
    return now
}
