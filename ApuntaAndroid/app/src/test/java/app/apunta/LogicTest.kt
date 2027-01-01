package app.apunta

import app.apunta.data.Profile
import app.apunta.data.newerRelease
import app.apunta.data.Subtask
import app.apunta.logic.MoodleEvent
import app.apunta.logic.StepState
import app.apunta.logic.calendarFeedUrls
import app.apunta.logic.expensesCsv
import app.apunta.logic.isAssignment
import app.apunta.logic.moodleSummary
import app.apunta.logic.moodleUrlProblem
import app.apunta.logic.parseQr
import app.apunta.logic.setupLead
import app.apunta.logic.setupSteps
import app.apunta.logic.toCsv
import app.apunta.logic.toRow
import app.apunta.logic.todosCsv
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertFalse
import app.apunta.data.Category
import app.apunta.data.Expense
import app.apunta.data.ExpenseCategory
import app.apunta.data.LocalStore
import app.apunta.data.Priority
import app.apunta.data.Status
import app.apunta.data.Tag
import app.apunta.data.Todo
import app.apunta.data.todoFromServer
import app.apunta.logic.BudgetState
import app.apunta.logic.BudgetStatus
import app.apunta.logic.ExpenseOp
import app.apunta.logic.PeriodMode
import app.apunta.logic.applyExpenseOps
import app.apunta.logic.budgetStatus
import app.apunta.logic.categoryBreakdown
import app.apunta.logic.comparison
import app.apunta.logic.dayBars
import app.apunta.logic.formatMoney
import app.apunta.logic.groupByDay
import app.apunta.logic.parseAmount
import app.apunta.logic.periodAt
import app.apunta.logic.with
import app.apunta.logic.Reminder
import app.apunta.logic.TodoOp
import app.apunta.logic.WeekTasks
import app.apunta.logic.adding
import app.apunta.logic.afterUpload
import app.apunta.logic.applyCategoryOps
import app.apunta.logic.applyOps
import app.apunta.logic.buildMonth
import app.apunta.logic.buildWeeklySummary
import app.apunta.logic.categoryId
import app.apunta.logic.authErrorText
import app.apunta.logic.cleanTotpCode
import app.apunta.logic.columns
import app.apunta.logic.groupByDue
import app.apunta.logic.loadOps
import app.apunta.logic.newCreate
import app.apunta.logic.nextReminder
import app.apunta.logic.openTodosSummary
import app.apunta.logic.parseReminders
import app.apunta.logic.saveOps
import app.apunta.logic.searchTodos
import app.apunta.logic.dueLine
import app.apunta.logic.remindersDue
import app.apunta.logic.sharedToTodo
import app.apunta.logic.snoozed
import app.apunta.logic.toJson
import app.apunta.logic.tokenAal
import app.apunta.logic.withCategory
import app.apunta.logic.withDelete
import app.apunta.logic.withUpdate
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.file.Files
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.Base64

class LogicTest {
    private val now = ZonedDateTime.of(2026, 12, 9, 15, 0, 0, 0, ZoneId.of("America/Guayaquil")) // miércoles
    private val math = Category("c1", "Cálculo", "#4e7d82")

    private fun todo(id: String, days: Int? = null, priority: Priority = Priority.Medium) = Todo(
        id, "Tarea $id", priority = priority, createdAt = "2026-12-01T00:00:00+00:00", updatedAt = "2026-12-01T00:00:00+00:00",
        dueDate = days?.let { now.plusDays(it.toLong()).toInstant().toString() },
    )

    // ── Cola sin conexión ──

    @Test fun `editar algo creado sin red se funde con su creacion`() {
        val create = newCreate(columns("title" to "Leer"), emptyList())
        val ops = listOf<TodoOp>(create).withUpdate(create.id, columns("title" to "Leer más", "category_id" to "c1"), listOf(Tag("t", "x")))
        assertEquals(1, ops.size)
        val seen = applyOps(emptyList(), ops, listOf(math)).single()
        assertEquals("Leer más", seen.title)
        assertEquals(math, seen.category)
        assertEquals(listOf("x"), seen.tags.map { it.name })
    }

    @Test fun `dos ediciones se juntan y el borrado las descarta`() {
        val ops = emptyList<TodoOp>().withUpdate("a", columns("title" to "1", "priority" to Priority.High), null).withUpdate("a", columns("title" to "2"), null)
        assertEquals(TodoOp.Update("a", columns("title" to "2", "priority" to Priority.High)), ops.single())
        assertEquals(listOf<TodoOp>(TodoOp.Delete("a")), ops.withDelete("a"))
    }

    @Test fun `lo pendiente se ve encima de lo del servidor`() {
        val create = newCreate(columns("title" to "Nueva"), emptyList())
        val ops = listOf<TodoOp>(create)
            .withUpdate("a", columns("status" to Status.Completed, "category_id" to null), null).withDelete("b")
        val seen = applyOps(listOf(todo("a").copy(category = math, categoryId = "c1"), todo("b"), todo("c")), ops, listOf(math))
        assertEquals(listOf(create.id, "a", "c"), seen.map { it.id })
        assertTrue(seen[1].isDone)
        assertNull(seen[1].category)
    }

    @Test fun `lo que se cambia mientras se sube no se pierde`() {
        val create = newCreate(columns("title" to "A"), emptyList())
        val queue = listOf<TodoOp>(create)
        assertEquals(emptyList<TodoOp>(), queue.afterUpload(create))
        val edited = queue.withUpdate(create.id, columns("title" to "B"), null).afterUpload(create).single()
        assertEquals("B", (edited as TodoOp.Update).updates["title"].toString().trim('"'))
        assertEquals(listOf<TodoOp>(TodoOp.Delete(create.id)), queue.withDelete(create.id).afterUpload(create))
    }

    @Test fun `la cola sobrevive a cerrar la app y a un archivo roto`() {
        val store = LocalStore(Files.createTempDirectory("apunta").toFile())
        val ops = listOf(newCreate(columns("title" to "A", "due_date" to null), listOf(Tag("t", "x"))), TodoOp.Delete("b"))
        store.saveOps("u", ops)
        store.saveOps("u", ops)
        assertEquals(ops, store.loadOps("u"))
        assertEquals(emptyList<TodoOp>(), store.loadOps("otra cuenta"))
        store.write("outbox-todos-u.json", "{roto")
        assertEquals(emptyList<TodoOp>(), store.loadOps("u"))
    }

    @Test fun `lee una tarea tal como la manda PostgREST`() {
        val row = """{"id":"a","title":"T","status":"in_progress","priority":"urgent","due_date":"2026-12-10T04:59:00+00:00",
            "created_at":"2026-12-01T00:00:00.123456+00:00","updated_at":"2026-12-01T00:00:00+00:00","reminders":[{"before":60}],"user_id":"u",
            "category":null,"subtasks":[{"id":"s","title":"x","completed":true}],"tags":[{"tag":{"id":"t","name":"n"}},{"tag":null}]}"""
        val todo = todoFromServer(Json.parseToJsonElement(row).jsonObject)
        assertEquals(listOf(Tag("t", "n")), todo.tags)
        assertEquals(Instant.parse("2026-12-10T04:59:00Z"), todo.due)
    }

    // ── Lista ──

    @Test fun `agrupa por dia de entrega en orden`() {
        val list = listOf(todo("sin"), todo("lejos", 9), todo("sab", 3), todo("man", 1), todo("hoy", 0), todo("hoyU", 0, Priority.Urgent), todo("dom", 4), todo("tarde", -2))
        val groups = groupByDue(list, now)
        assertEquals(listOf("Vencidas", "Hoy", "Mañana", "Sábado", "Domingo", "Más adelante", "Sin fecha"), groups.map { it.label })
        assertEquals(listOf("hoyU", "hoy"), groups[1].items.map { it.id })
        assertEquals("mié 9 dic", groups[1].sublabel)
        assertEquals("desde 16 dic", groups[5].sublabel)
        assertEquals("1 vencida · 2 para hoy · 3 en los próximos 7 días", openTodosSummary(list, now))
    }

    @Test fun `busca en categoria y etiquetas`() {
        val list = listOf(todo("a").copy(category = math), todo("b").copy(tags = listOf(Tag("t", "Urgencias"))), todo("c"))
        assertEquals(listOf("a"), searchTodos(list, " cálc ").map { it.id })
        assertEquals(listOf("b"), searchTodos(list, "URGEN").map { it.id })
    }

    // ── Recordatorios ──

    @Test fun `recordatorios validos, sin repetir y como mucho cinco`() {
        val raw = Json.parseToJsonElement("""[{"before":60},{"before":"60"},{"before":99999},{"at":"2026-12-10T10:00:00.000Z"},{"at":"ayer"},3]""")
        val list = parseReminders(raw)
        assertEquals(listOf(Reminder.Before(60), Reminder.At(Instant.parse("2026-12-10T10:00:00Z"))), list)
        assertEquals(list, parseReminders(list.toJson()))
        assertEquals(list, list.adding(Reminder.Before(60)))
        assertEquals(5, (0..9).fold(list) { acc, n -> acc.adding(Reminder.Before(n)) }.size)
        val due = Instant.parse("2026-12-10T12:00:00Z")
        assertEquals(Instant.parse("2026-12-10T10:00:00Z"), nextReminder(raw, due, Instant.parse("2026-12-10T09:00:00Z")))
        assertEquals(Instant.parse("2026-12-10T11:00:00Z"), nextReminder(raw, due, Instant.parse("2026-12-10T10:30:00Z")))
        assertNull(nextReminder(raw, null, due))
    }

    // ── Acceso ──

    @Test fun `errores de acceso en espanol`() {
        assertEquals("Correo o contraseña incorrectos.", authErrorText("Invalid login credentials", 400, "x"))
        assertEquals("El código no es válido. Comprueba que es el actual e inténtalo de nuevo.", authErrorText("Invalid TOTP code entered", 422, "x"))
        assertEquals("El enlace caducó o ya se usó. Pide uno nuevo.", authErrorText("Email link is invalid or has expired", 403, "x"))
        assertEquals("Espera 42 segundos antes de pedir otro correo.", authErrorText("For security purposes, you can only request this after 42 seconds.", 429, "x"))
        assertEquals("x", authErrorText("boom", 500, "x"))
    }

    @Test fun `lee el nivel de la sesion y limpia el codigo`() {
        val payload = Base64.getUrlEncoder().withoutPadding().encodeToString("""{"aal":"aal2"}""".toByteArray())
        assertEquals("aal2", tokenAal("h.$payload.s"))
        assertEquals("aal1", tokenAal("roto"))
        assertEquals("123456", cleanTotpCode("123 4567"))
    }

    // ── Avisos en el teléfono y compartir ──

    @Test fun `solo suena lo que toca desde la ultima vez`() {
        val t = now.toInstant()
        val due = t.plusSeconds(3600)
        val json = listOf(Reminder.Before(60), Reminder.Before(0)).toJson()
        assertTrue(remindersDue(json, due, t.minusSeconds(5), t))
        // Ya avisado, aún no llega, o pasó hace demasiado (teléfono apagado)
        assertTrue(!remindersDue(json, due, t, t.plusSeconds(60)))
        assertTrue(!remindersDue(json, due, Instant.EPOCH, t.minusSeconds(1)))
        assertTrue(!remindersDue(json, due, Instant.EPOCH, due.plusSeconds(7 * 3600)))
        assertTrue(remindersDue(json, due, Instant.EPOCH, due.plusSeconds(5 * 3600)))
    }

    @Test fun `texto del aviso`() {
        val t = now.toInstant()
        fun line(minutes: Long) = dueLine(t.plusSeconds(minutes * 60), t, now.zone)
        assertEquals("Vence ahora · miércoles, 9 dic, 15:00", line(0))
        assertEquals("Vence en 59 min · miércoles, 9 dic, 15:59", line(59))
        assertEquals("Vence en 24 h · jueves, 10 dic, 15:00", line(1440))
        assertEquals("Vence en 7 días · miércoles, 16 dic, 15:00", line(10080))
        assertEquals("Venció el miércoles, 9 dic, 14:00", line(-60))
        assertEquals("Te pediste un recordatorio de esta tarea", dueLine(null, t))
    }

    @Test fun `posponer no pasa del maximo ni pierde lo que aun va a sonar`() {
        val t = now.toInstant()
        val due = t.plusSeconds(1800)
        val until = t.plusSeconds(3600)
        val past = Reminder.At(t.minusSeconds(60))
        assertEquals(listOf(Reminder.Before(10), Reminder.At(until)), listOf(past, Reminder.Before(10)).snoozed(until, due, t))
        val full = listOf(0, 10, 60, 180, 1440).map { Reminder.Before(it) }
        assertEquals(listOf(0, 10, 180, 1440).map { Reminder.Before(it) } + Reminder.At(until), full.snoozed(until, due, t))
    }

    @Test fun `lo compartido se vuelve tarea`() {
        assertNull(sharedToTodo(" ", ""))
        assertEquals("Taller 3" to "https://aula.edu/t3", sharedToTodo("Taller 3", "https://aula.edu/t3"))
        assertEquals("Informe" to "Formato APA\nMáx. 5", sharedToTodo(null, "Informe\nFormato APA\nMáx. 5"))
        val long = "a".repeat(200)
        val (title, description) = sharedToTodo(null, long)!!
        assertEquals(120, title.length)
        assertEquals(long, description)
    }

    // ── Categorías sin conexión ──

    @Test fun `las categorias se suben antes que las tareas que las usan`() {
        val create = newCreate(columns("title" to "Leer", "category_id" to "nueva"), emptyList())
        val first = TodoOp.SaveCategory(Category("nueva", "Álgebra"))
        val renamed = TodoOp.SaveCategory(Category("nueva", "Álgebra II"))
        val ops = listOf<TodoOp>(create).withCategory(first).withCategory(renamed)
        assertEquals(listOf(renamed, create), ops)
        val categories = applyCategoryOps(listOf(math), ops)
        // «Á» se ordena como «A»
        assertEquals(listOf("Álgebra II", "Cálculo"), categories.map { it.name })
        assertEquals("Álgebra II", applyOps(emptyList(), ops, categories).single().category?.name)
    }

    @Test fun `borrar una categoria deja sus tareas sin ella, tambien las que estan por subir`() {
        val create = newCreate(columns("title" to "Leer", "category_id" to "c1"), emptyList())
        val ops = listOf<TodoOp>(create).withUpdate("a", columns("category_id" to "c1"), null).withCategory(TodoOp.DeleteCategory("c1"))
        assertEquals(TodoOp.DeleteCategory("c1"), ops.first())
        assertTrue(ops.none { it.categoryId == "c1" })
        val seen = applyOps(listOf(todo("b").copy(categoryId = "c1", category = math)), ops, applyCategoryOps(listOf(math), ops))
        assertTrue(seen.all { it.categoryId == null && it.category == null })
    }

    @Test fun `la bandeja con categorias se guarda y se lee`() {
        val store = LocalStore(Files.createTempDirectory("apunta").toFile())
        val ops = listOf(TodoOp.SaveCategory(math), TodoOp.DeleteCategory("c2"))
        store.saveOps("u", ops)
        assertEquals(ops, store.loadOps("u"))
    }

    // ── Mes y resumen semanal (mismos casos que la web) ──

    @Test fun `el mes va de lunes a domingo y marca las semanas cargadas`() {
        val zone = ZoneId.of("America/Guayaquil")
        fun at(day: Int, hour: Int = 12) = ZonedDateTime.of(2027, 3, day, hour, 0, 0, 0, zone).toInstant().toString()
        fun due(id: String, day: Int, hour: Int = 12) = todo(id).copy(dueDate = at(day, hour))
        val weeks = buildMonth(
            YearMonth.of(2027, 3),
            listOf(due("a", 15, 18), due("b", 15, 8), due("c", 15), due("d", 17), due("e", 19), due("f", 23), due("x", 19).copy(status = Status.Completed), todo("y")),
            zone,
        )
        assertEquals(5, weeks.size)
        assertEquals(LocalDate.of(2027, 3, 1), weeks.first().days.first().date)
        assertEquals(LocalDate.of(2027, 4, 4), weeks.last().days.last().date)
        assertEquals(listOf("b", "c", "a"), weeks[2].days[0].items.map { it.id })
        assertEquals(5, weeks[2].count)
        assertTrue(weeks[2].busy && !weeks[3].busy)
    }

    private val march = ZonedDateTime.of(2027, 3, 10, 10, 0, 0, 0, ZoneId.of("America/Guayaquil")) // miércoles
    private fun weekTodo(due: String?, status: Status = Status.Pending, completed: String? = null) =
        todo("w").copy(dueDate = due?.let { "$it-05:00" }, status = status, completedAt = completed?.let { "$it-05:00" })
    private fun expense(at: String, amount: Double, category: ExpenseCategory = ExpenseCategory.Food) = Expense("e", amount, category, spentAt = "$at-05:00")

    @Test fun `resumen de la semana`() {
        val summary = buildWeeklySummary(
            listOf(
                weekTodo(null, Status.Completed, "2027-03-09T12:00:00"), weekTodo(null, Status.Completed, "2027-03-05T12:00:00"),
                weekTodo("2027-03-09T23:00:00"), weekTodo("2027-03-10T09:00:00", Status.InProgress), weekTodo("2027-03-10T23:00:00"),
                weekTodo("2027-03-14T20:00:00"), weekTodo("2027-03-16T10:00:00"), weekTodo(null),
            ),
            listOf(expense("2027-03-08T09:00:00", 10.0, ExpenseCategory.Transport), expense("2027-03-09T13:00:00", 25.0), expense("2027-03-02T13:00:00", 20.0)),
            50.0, march,
        )
        assertEquals(WeekTasks(done = 1, dueRest = 2, overdue = 2, upcoming = 2), summary.tasks)
        assertEquals(70, summary.money.status?.percent)
        assertEquals("Te quedan $15.00. $15.00 más que la semana pasada a estas alturas. Lo que más: comida ($25.00).", summary.money.note)
    }

    @Test fun `titular de la semana`() {
        fun headline(todos: List<Todo>, spent: Double, budget: Double?) =
            buildWeeklySummary(todos, if (spent > 0) listOf(expense("2027-03-09T10:00:00", spent)) else emptyList(), budget, march).headline
        val late = weekTodo("2027-03-09T10:00:00")
        val soon = weekTodo("2027-03-12T10:00:00")
        val done = weekTodo(null, Status.Completed, "2027-03-09T10:00:00")
        assertTrue("Semana apretada" in headline(listOf(late), 60.0, 50.0))
        assertTrue("Tienes 1 entrega atrasada" in headline(listOf(late), 0.0, null))
        assertTrue("te pasaste del presupuesto" in headline(emptyList(), 60.0, 50.0))
        assertTrue("poco margen de presupuesto" in headline(listOf(soon), 45.0, 50.0))
        assertTrue("Te queda 1 entrega esta semana y ya cerraste 1" in headline(listOf(soon, done), 0.0, null))
        assertTrue("Semana al día" in headline(listOf(done), 0.0, null))
        assertTrue("Semana tranquila" in headline(emptyList(), 0.0, null))
    }

    // ── Gastos (mismos casos que la web) ──

    @Test fun `importes escritos a mano`() {
        for ((text, amount) in listOf("4,50" to 4.5, "$4.5" to 4.5, "  12 " to 12.0, "0,99" to 0.99, "3.456" to 3.46, "-5" to 5.0)) assertEquals(amount, parseAmount(text)!!, 0.0)
        for (text in listOf("", "abc", "0", "-", ".", "0.001", "100000", "1,234.50")) assertNull(text, parseAmount(text))
        assertEquals("$1,234.00", formatMoney(1234.0))
    }

    @Test fun `periodos de gastos y su comparacion`() {
        val week = periodAt(PeriodMode.Week, 0, march)
        assertEquals("8 – 14 de marzo", week.label)
        assertEquals("29 de mar – 4 de abr", periodAt(PeriodMode.Week, 3, march).label)
        val past = periodAt(PeriodMode.Month, -1, march)
        assertEquals("Febrero de 2027", past.label)
        assertEquals(march.withDayOfMonth(1).toLocalDate(), past.end.toLocalDate())
        // El viernes pasado todavía no cuenta: hoy es miércoles
        val expenses = listOf(expense("2027-03-02T10:00:00", 20.0), expense("2027-03-05T10:00:00", 500.0), expense("2027-03-09T10:00:00", 30.0))
        assertEquals("$10.00 más que la semana pasada a estas alturas", comparison(expenses, week, march))
        assertEquals("$25.00 menos que el mes pasado", comparison(listOf(expense("2027-01-15T10:00:00", 40.0), expense("2027-02-15T10:00:00", 15.0)), past, march))
        assertEquals("", comparison(emptyList(), week, march))
    }

    @Test fun `estado del presupuesto`() {
        assertEquals(BudgetStatus(40, BudgetState.Ok, "Te quedan $60.00"), budgetStatus(40.0, 100.0, true))
        assertEquals(BudgetStatus(85, BudgetState.Warn, "Te quedan $15.00 para el resto de la semana"), budgetStatus(85.0, 100.0, true))
        assertEquals("Te pasaste por $20.00", budgetStatus(120.0, 100.0, true).message)
        assertEquals("Sobraron $15.00", budgetStatus(85.0, 100.0, false).message)
        assertEquals(BudgetState.Warn, budgetStatus(0.1 + 0.2, 0.3, true).state)
    }

    @Test fun `barras, categorias y dias de gastos`() {
        val items = listOf(expense("2027-03-10T21:00:00", 0.1), expense("2027-03-09T08:00:00", 5.0), expense("2027-03-08T09:00:00", 15.0, ExpenseCategory.Transport))
        val bars = dayBars(items, periodAt(PeriodMode.Week, 0, march))
        assertEquals(listOf("Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"), bars.map { it.tick })
        assertEquals(listOf(1f, 0.04f, 0f), listOf(bars[0], bars[2], bars[3]).map { it.height })
        assertEquals(listOf("1", "5", "10", "15", "20", "25", "30"), dayBars(emptyList(), periodAt(PeriodMode.Month, 0, march)).map { it.tick }.filter { it.isNotEmpty() })
        assertEquals(listOf(ExpenseCategory.Transport to 75, ExpenseCategory.Food to 25), categoryBreakdown(items).map { it.category to it.percent })
        // A las 21:00 de aquí ya es el día 11 en UTC
        assertEquals(listOf("Hoy", "Ayer", "Lunes 8 de marzo"), groupByDay(items, march).map { it.label })
    }

    @Test fun `gastos sin conexion`() {
        fun item(id: String, amount: Double) = expense("2027-03-09T10:00:00", amount).copy(id = id)
        val ops = emptyList<ExpenseOp>().with(ExpenseOp("n", item("n", 1.0))).with(ExpenseOp("n", item("n", 2.0))).with(ExpenseOp("b"))
        assertEquals(2, ops.size)
        assertEquals(listOf("a" to 5.0, "n" to 2.0), applyExpenseOps(listOf(item("a", 5.0), item("b", 6.0)), ops).map { it.id to it.amount })
        val store = LocalStore(Files.createTempDirectory("apunta").toFile())
        store.writeList("ops", ExpenseOp.serializer(), ops)
        assertEquals(ops, store.readList("ops", ExpenseOp.serializer()))
    }

    @Test fun csvComoElDeLaWeb() {
        val zone = ZoneId.of("America/Guayaquil")
        assertEquals("\uFEFFT\r\n\"uno; dos\"\r\n\"dijo \"\"hola\"\"\"\r\n\"a\nb\"\r\n\r\n", toCsv(listOf("T"), listOf(listOf("uno; dos"), listOf("dijo \"hola\""), listOf("a\nb"), listOf(null))))
        val todo = Todo(
            "1", "Taller 4", status = Status.InProgress, priority = Priority.Urgent, dueDate = "2027-03-10T23:59:00-05:00", createdAt = "2027-03-01T08:00:00-05:00", updatedAt = "",
            category = Category("c", "Cálculo II"), tags = listOf(Tag("a", "examen"), Tag("b", "grupo")), subtasks = listOf(Subtask("s", "x", true), Subtask("t", "y")),
        )
        assertEquals("Taller 4;;En curso;Urgente;Cálculo II;examen, grupo;2027-03-10 23:59;;1/2;2027-03-01 08:00", todosCsv(listOf(todo), zone).split("\r\n")[1])
        val expense = Expense("1", 3.5, ExpenseCategory.Food, "Almuerzo", "2027-03-10T13:15:00-05:00", "telegram")
        assertEquals("2027-03-10 13:15;3.50;Comida;Almuerzo;Telegram", expensesCsv(listOf(expense), zone).split("\r\n")[1])
    }

    @Test fun entregasDeMoodle() {
        val now = Instant.parse("2027-03-01T12:00:00Z")
        fun event(title: String, hours: Long, vararg categories: String) =
            MoodleEvent("u", title, dtstart = now.plusSeconds(hours * 3600).toString(), categories = categories.toList(), url = "https://campus.edu/1")
        assertFalse(event("Asistencia de hoy", 5).isAssignment(now))
        assertFalse(event("Charla", -5).isAssignment(now))
        assertTrue(event("Charla", 5).isAssignment(now))
        assertTrue(event("Parcial", -5, "Examen").isAssignment(now))
        fun row(title: String, hours: Long) = event(title, hours).toRow("yo", now).mapValues { it.value.jsonPrimitive.content }
        val row = row("[Cálculo] Taller 4 is due", 80)
        assertEquals(listOf("Taller 4", "medium", "pending", "u", "🔗 https://campus.edu/1"), listOf("title", "priority", "status", "moodle_uid", "description").map { row[it] })
        assertEquals(listOf("urgent", "urgent", "high", "low"), listOf(-3L, 23L, 24L, 168L).map { row("x", it)["priority"] })
        assertEquals("La URL no es válida", moodleUrlProblem("campus calendar"))
        assertEquals("La URL no parece ser un calendario iCal válido", moodleUrlProblem("https://campus.edu/inicio"))
        assertNull(moodleUrlProblem("https://campus.edu/calendar/export_execute.php?userid=1&authtoken=ab"))
        assertEquals("1 entrega nueva; 3 ya estaban.", moodleSummary(1, 3))
    }

    @Test fun puestaAPunto() {
        val empty = setupSteps(Profile("1"), "yo@example.com", phone = false)
        assertEquals(listOf(StepState.Next, StepState.Pending, StepState.Pending, StepState.Pending), empty.map { it.state })
        assertEquals("Te falta poner tu nombre, vincular Telegram y conectar Moodle para sacarle todo el partido a Apunta.", setupLead(empty, true))
        val full = Profile("1", "Ana", 50.0, JsonPrimitive(7), "https://campus.edu/calendar/x.ics")
        val done = setupSteps(full, "yo@example.com", phone = false)
        assertEquals("Todo listo: tus entregas llegan de Moodle y Apunta te avisa a tiempo.", setupLead(done, true))
        assertEquals("Conectado a campus.edu", done[2].summary)
        val off = setupSteps(full.copy(alertsOn = false), null, phone = true)
        assertEquals("Te falta activar los avisos para sacarle todo el partido a Apunta.", setupLead(off, false))
        val phone = setupSteps(full.copy(telegramId = null), null, phone = true).last()
        assertEquals(StepState.Done, phone.state)
        assertTrue(phone.summary.startsWith("Urgentes con 72 h de margen, aquí ·"))
    }

    @Test fun enlaceDeCalendarioYQr() {
        assertEquals("https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Fx.co%2Ffunctions%2Fv1%2Fcalendar-feed%3Ftoken%3Dab", calendarFeedUrls("https://x.co/", "ab").google)
        val svg = """<svg width="9" height="9"><rect x="0" y="0" width="3" height="3" style="fill:black;stroke:none"/><rect x="3" y="0" width="3" height="3" style="fill:white"/><rect x="6" y="3" width="3" height="3" style="fill:black"/></svg>"""
        assertEquals(listOf(9f, 0f, 0f, 3f, 6f, 3f, 3f), parseQr(svg)!!.toList())
        assertNull(parseQr("nada"))
    }

    @Test
    fun `solo avisa de una versión más nueva y con descarga segura`() {
        fun json(code: Int, url: String) = """{"versionCode":$code,"versionName":"1.1.0","url":"$url"}"""
        assertEquals("1.1.0", newerRelease(json(2, "https://example.com/apunta.apk"), 1)?.versionName)
        assertNull(newerRelease(json(1, "https://example.com/apunta.apk"), 1))
        assertNull(newerRelease(json(2, "http://example.com/apunta.apk"), 1))
        // Lo que se publica de verdad
        newerRelease(java.io.File("../../ListaTareas/public/android.json").readText(), 0)!!
    }
}
