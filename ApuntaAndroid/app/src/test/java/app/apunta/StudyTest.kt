package app.apunta

import app.apunta.data.AppJson
import app.apunta.data.BadAnswer
import app.apunta.data.Todo
import app.apunta.data.jsonIn
import app.apunta.logic.Block
import app.apunta.logic.Exam
import app.apunta.logic.Explanation
import app.apunta.logic.MindMapNode
import app.apunta.logic.Phase
import app.apunta.logic.PomodoroCycle
import app.apunta.logic.Question
import app.apunta.logic.QuestionType
import app.apunta.logic.busyDays
import app.apunta.logic.foldableBranches
import app.apunta.logic.grade
import app.apunta.logic.layoutMindMap
import app.apunta.logic.markdownBlocks
import app.apunta.logic.mindMapFrom
import app.apunta.logic.mindMapKey
import app.apunta.logic.mindMapToMermaid
import app.apunta.logic.sanitizeLabel
import app.apunta.logic.splitIntoChunks
import app.apunta.logic.usableQuestions
import app.apunta.logic.visibleNodes
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.decodeFromJsonElement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneOffset

class StudyTest {
    private fun tree(json: String) = mindMapFrom(AppJson.parseToJsonElement(json))

    private fun todo(id: String, due: String) = Todo(id, "Tarea $id", createdAt = due, updatedAt = due, dueDate = due)

    @Test
    fun `la respuesta de la IA se lee aunque traiga adornos`() {
        val wrapped = "Claro:\n```json\n{\"explanation\": \"Hola\", \"keyPoints\": [\"a\"]}\n```"
        assertEquals(Explanation("Hola", listOf("a")), AppJson.decodeFromJsonElement<Explanation>(jsonIn(wrapped)))
        assertThrows(BadAnswer::class.java) { jsonIn("Lo siento, no puedo.") }
    }

    @Test
    fun `los trozos del PDF se solapan y cubren todo`() {
        val text = (1..200).joinToString(" ") { "Esta es la frase número $it del documento." }
        val chunks = splitIntoChunks(text)
        assertTrue(chunks.all { it.length in 51..1000 })
        for (n in 1..200) assertTrue("falta la frase $n", chunks.any { "número $n del documento." in it })
        assertEquals(emptyList<String>(), splitIntoChunks("muy corto"))
    }

    @Test
    fun `el mapa se limpia y se acota`() {
        assertEquals("Límite de f x: definición", sanitizeLabel("- **Límite** de f(x):: definición;"))
        assertTrue(sanitizeLabel("palabra ".repeat(20)).let { it.length <= 60 && it.endsWith("…") })
        assertNull(tree("""{"label": "Solo el tema"}"""))

        val wide = (1..12).joinToString(",", "{\"tema\":\"T\",\"ramas\":[", "]}") { r -> "{\"idea\":\"R$r\",\"detalles\":[${(1..9).joinToString(",") { "\"D$r-$it\"" }}]}" }
        val map = tree(wide)!!
        assertEquals(8, map.children.size)
        assertEquals(45, map.size)
        assertTrue(tree("""{"label":"T","children":[{"label":"A"},{"label":"a"},{"label":""}]}""")!!.children.size == 1)
        assertEquals("derivadas e integrales", mindMapKey("  Derivadas  e Íntegrales "))
    }

    @Test
    fun `plegar una rama la resume y el resto no se pisa`() {
        val map = MindMapNode("T", listOf(MindMapNode("A", listOf(MindMapNode("A1"), MindMapNode("A2"))), MindMapNode("B")))
        assertEquals(setOf("0_0"), foldableBranches(map))
        val folded = visibleNodes(map, setOf("0_0"))
        assertEquals(listOf("T", "A", "B"), folded.map { it.label })
        assertEquals(2, folded[1].hidden)
        assertEquals("mindmap\n  n0((T))\n    n0_0[A · 2 más]\n    n0_1[B]", mindMapToMermaid(map, setOf("0_0")))

        val nodes = visibleNodes(map, emptySet())
        assertEquals(listOf("T", "A"), nodes.find { it.label == "A1" }!!.context)
        // Un padre muy alto también respeta a los de al lado
        val heights = listOf(20, 90, 20, 20, 20)
        val places = layoutMindMap(nodes, List(5) { 50 }, heights, 10, 5)
        for ((depth, column) in nodes.indices.groupBy { nodes[it].depth }) {
            assertTrue(column.all { places[it].first == depth * 60 })
            column.zipWithNext { a, b -> assertTrue("se pisan ${nodes[a].label} y ${nodes[b].label}", places[a].second + heights[a] <= places[b].second) }
        }
    }

    @Test
    fun `el examen se corrige sin fijarse en mayúsculas ni en cómo llegó la respuesta`() {
        val questions = usableQuestions(
            listOf(
                Question(1, QuestionType.Choice, "¿A?", listOf("Uno", "Dos"), JsonPrimitive("Uno"), points = 10),
                Question(1, QuestionType.TrueFalse, "¿B?", correctAnswer = JsonPrimitive(true), points = 10),
                Question(1, QuestionType.Short, "¿C?", correctAnswer = JsonPrimitive("Derivada"), points = 20),
                Question(1, QuestionType.Choice, "Sin opciones", correctAnswer = JsonPrimitive("x")),
                Question(1, QuestionType.Short, "¿D?", correctAnswer = buildJsonArray { }),
            ),
        )
        assertEquals(listOf(1, 2, 3), questions.map { it.id })
        val exam = Exam("e", "T", questions)
        val result = grade(exam, mapOf(1 to "Dos", 2 to "true", 3 to " derivada. "))
        assertEquals(30, result.score)
        assertEquals(75, result.percentage)
        assertEquals(2, result.correct)
        assertEquals(0, grade(exam, emptyMap()).score)
        // Guardado por la web con «Verdadero»
        assertTrue(grade(Exam("e", "T", listOf(questions[1].copy(correctAnswer = JsonPrimitive("Verdadero")))), mapOf(2 to "true")).details.single().isCorrect)
    }

    @Test
    fun `el pomodoro completa el ciclo y aguanta la app cerrada`() {
        var cycle = PomodoroCycle(label = "Cálculo").started(0)
        assertEquals(25 * 60, cycle.left(0))
        assertEquals(24 * 60, cycle.left(60_000))
        cycle = cycle.paused(60_000)
        assertEquals(24 * 60, cycle.left(999_999_999))
        cycle = cycle.started(100_000)
        assertFalse(cycle.isOver(100_000))
        assertTrue(cycle.isOver(100_000 + 24 * 60_000))

        val phases = generateSequence(PomodoroCycle()) { it.next() }.take(9).map { it.phase }.toList()
        assertEquals(listOf(Phase.Focus, Phase.ShortBreak, Phase.Focus, Phase.ShortBreak, Phase.Focus, Phase.ShortBreak, Phase.Focus, Phase.LongBreak, Phase.Focus), phases)
        assertEquals(0, generateSequence(PomodoroCycle()) { it.next() }.elementAt(8).completed)
        assertEquals("Cálculo", cycle.next().label)
    }

    @Test
    fun `un día está cargado con tres pendientes`() {
        val day = "2026-03-10T12:00:00+00:00"
        val todos = listOf(todo("1", day), todo("2", day), todo("3", day), todo("4", "2026-03-11T12:00:00+00:00"))
        assertEquals(listOf("2026-03-10"), busyDays(todos, ZoneOffset.UTC).keys.map { it.toString() })
    }

    @Test
    fun `el Markdown se parte en bloques`() {
        assertEquals(
            listOf(Block.Heading("Idea"), Block.Paragraph("Una\nfrase"), Block.Bullet("uno"), Block.Bullet("dos")),
            markdownBlocks("## Idea\n\nUna\nfrase\n- uno\n2. dos"),
        )
    }
}
