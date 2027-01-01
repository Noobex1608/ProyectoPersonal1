package app.apunta.data

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import app.apunta.logic.AnswerDetail
import app.apunta.logic.Exam
import app.apunta.logic.ExamResult
import app.apunta.logic.Explanation
import app.apunta.logic.MindMapNode
import app.apunta.logic.PdfAnalysis
import app.apunta.logic.Question
import app.apunta.logic.columns
import app.apunta.logic.detailedExplanation
import app.apunta.logic.grade
import app.apunta.logic.mindMapFrom
import app.apunta.logic.mindMapKey
import app.apunta.logic.splitIntoChunks
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException
import com.tom_roush.pdfbox.text.PDFTextStripper
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import io.github.jan.supabase.storage.storage
import io.ktor.http.ContentType
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonElement
import java.io.File
import java.time.Instant
import java.util.UUID

/** La opción «Otro tema» de la lista de entregas. */
const val OTHER_TOPIC = "other"
private const val MAX_PDF = 5 * 1024 * 1024

enum class MapSource(val id: String) { Topic("topic"), Pdf("pdf") }

@Serializable
data class SavedMap(
    val id: String,
    val source: String,
    @SerialName("source_key") val key: String,
    val title: String,
    val tree: JsonElement,
    @SerialName("updated_at") val updatedAt: String,
) {
    val isPdf get() = source == MapSource.Pdf.id
}

/** El mapa abierto. [savedAt] es null si no se pudo guardar. */
data class OpenMap(val tree: MindMapNode, val key: String, val savedAt: Instant?, val fromSaved: Boolean)

@Serializable
data class ExamRow(val topic: String = "", val questions: List<Question> = emptyList())

@Serializable
data class Attempt(
    val id: String,
    @SerialName("exam_id") val examId: String,
    val score: Int,
    val percentage: Int,
    val details: List<AnswerDetail> = emptyList(),
    @SerialName("completed_at") val completedAt: String,
    private val exams: ExamRow? = null,
) {
    val exam get() = Exam(examId, exams?.topic?.ifBlank { null } ?: "Examen sin título", exams?.questions.orEmpty())
    val result get() = ExamResult(score, percentage, details)
}

class PickedPdf(val name: String, val bytes: ByteArray)

private class UserMessage(message: String) : Exception(message)

/** Algo que se le pide a la IA: si está en marcha y en qué falló. */
class AiJob {
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<AiError?>(null)

    suspend fun run(fallback: String, block: suspend () -> Unit) {
        if (busy) return
        busy = true
        error = null
        try {
            block()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = aiError(e, fallback)
        } finally {
            busy = false
        }
    }
}

/** La mesa de estudio. Vive aquí y no en la pantalla: una respuesta tarda, y mientras se puede mirar otra cosa. */
object StudyStore {
    private val jobs = SupervisorJob()

    var selected by mutableStateOf<String?>(null)
        private set
    var topic by mutableStateOf("")

    val explaining = AiJob()
    var explanation by mutableStateOf<Explanation?>(null)
        private set
    var explainedTopic by mutableStateOf("")
        private set

    val analyzing = AiJob()
    var pdf by mutableStateOf<PickedPdf?>(null)
        private set
    var pdfProblem by mutableStateOf<String?>(null)
        private set
    var reading by mutableStateOf(false)
        private set
    var analysis by mutableStateOf<PdfAnalysis?>(null)
        private set
    var pdfText by mutableStateOf("")
        private set

    val mapping = AiJob()
    var map by mutableStateOf<OpenMap?>(null)
        private set
    var savedMaps by mutableStateOf<List<SavedMap>>(emptyList())
        private set

    val examining = AiJob()
    var exam by mutableStateOf<Exam?>(null)
        private set
    var result by mutableStateOf<ExamResult?>(null)
        private set
    val answers = mutableStateMapOf<Int, String>()
    var secondsLeft by mutableStateOf(0)
        private set
    var submitting by mutableStateOf(false)
        private set
    var submitProblem by mutableStateOf<String?>(null)
        private set
    var attempts by mutableStateOf<List<Attempt>>(emptyList())
        private set
    private var clock: Job? = null

    private class Build(val source: MapSource, val title: String, val topic: String, val material: String)

    /** Con qué se hizo cada mapa de esta sesión, para pedir otro con lo mismo. */
    private val builds = mutableMapOf<String, Build>()
    private var lastBuild: Build? = null

    private fun launch(block: suspend () -> Unit) = appScope.launch(jobs) { block() }

    fun reset() {
        jobs.cancelChildren()
        selected = null
        topic = ""
        clearExplanation()
        clearPdf()
        closeMap()
        savedMaps = emptyList()
        builds.clear()
        lastBuild = null
        closeExam()
        attempts = emptyList()
    }

    /** Los mapas y las notas; sin conexión se quedan los que hubiera. */
    fun refresh() = launch {
        val id = AuthStore.userId ?: return@launch
        try {
            requireSession()
            savedMaps = supabase.from("mind_maps").select(MAP_COLUMNS) {
                filter { eq("user_id", id) }
                order("updated_at", Order.DESCENDING)
                limit(30)
            }.decodeList()
            attempts = supabase.from("exam_results").select(Columns.raw("*,exams(topic,questions)")) {
                filter { eq("user_id", id) }
                order("completed_at", Order.DESCENDING)
                limit(20)
            }.decodeList()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            logError("Mapas y notas", e)
        }
    }

    fun select(id: String) {
        if (selected == id) return
        selected = id
        topic = TodosStore.todos.find { it.id == id }?.title.orEmpty()
        // La explicación anterior era de otra entrega
        if (!explaining.busy) clearExplanation()
    }

    // ---------- Explicación ----------

    fun explain() {
        val asked = topic.trim()
        if (asked.isEmpty()) return
        // Al estudiar la entrega tal cual, su descripción da contexto
        val details = TodosStore.todos.find { it.id == selected }?.takeIf { it.title.trim() == asked }?.description
        explain(asked, if (details.isNullOrBlank()) asked else "$asked: $details")
    }

    /** Un nodo del mapa, explicado dentro de su tema. */
    fun explainConcept(concept: String, context: List<String>) {
        topic = concept
        explain(concept, if (context.isEmpty()) concept else "$concept (dentro de ${context.joinToString(" › ")})")
    }

    private fun explain(title: String, request: String) = launch {
        explaining.run("No se pudo generar la explicación") {
            explanation = null
            explainedTopic = title
            explanation = explainTopic(request)
        }
    }

    fun clearExplanation() {
        explanation = null
        explaining.error = null
    }

    // ---------- PDF ----------

    fun pick(context: Context, uri: Uri) = launch {
        clearPdf()
        reading = true
        try {
            pdf = withContext(Dispatchers.IO) { readPdf(context, uri) }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (e !is UserMessage) logError("Abrir el PDF", e)
            pdfProblem = (e as? UserMessage)?.message ?: "No se pudo abrir el archivo. Prueba a elegirlo otra vez."
        } finally {
            reading = false
        }
    }

    private fun readPdf(context: Context, uri: Uri): PickedPdf {
        val name = context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
        val bytes = context.contentResolver.openInputStream(uri)!!.use { input ->
            // Un byte más del límite basta para saber que se pasa, sin cargar un archivo enorme
            val buffer = ByteArray(MAX_PDF + 1)
            var size = 0
            while (size < buffer.size) size += input.read(buffer, size, buffer.size - size).also { if (it < 0) return@use buffer.copyOf(size) }
            throw UserMessage("El PDF pesa más de 5 MB. Prueba con uno más ligero o divídelo.")
        }
        if ("%PDF-" !in String(bytes, 0, minOf(bytes.size, 1024), Charsets.ISO_8859_1)) throw UserMessage("Ese archivo no es un PDF. Elige un archivo .pdf.")
        return PickedPdf(name ?: "documento.pdf", bytes)
    }

    fun analyze(context: Context) = launch {
        val file = pdf ?: return@launch
        if (reading || analyzing.busy) return@launch
        pdfProblem = null
        reading = true
        val chunks = try {
            splitIntoChunks(withContext(Dispatchers.Default) { textOf(context, file.bytes) }).ifEmpty { throw UserMessage("No se pudo extraer texto. El PDF podría ser una imagen escaneada.") }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (e !is UserMessage) logError("Leer el PDF", e)
            pdfProblem = (e as? UserMessage)?.message ?: "No se pudo leer el PDF. Puede estar dañado."
            return@launch
        } finally {
            reading = false
        }
        analyzing.run("No se pudo analizar el PDF") {
            val found = analyzePdf(chunks, file.name)
            pdfText = detailedExplanation(found, chunks)
            analysis = found
            launch { keepPdf(file, found) }
        }
    }

    private fun textOf(context: Context, bytes: ByteArray): String = try {
        PDFBoxResourceLoader.init(context.applicationContext)
        PDDocument.load(bytes).use { PDFTextStripper().getText(it) }.trim()
    } catch (_: InvalidPasswordException) {
        throw UserMessage("El PDF tiene contraseña. Guarda una copia sin ella y elígela aquí.")
    }

    /** Como en la web, una copia queda en la cuenta. Si falla, el análisis se ve igual. */
    private suspend fun keepPdf(file: PickedPdf, found: PdfAnalysis) {
        val id = AuthStore.userId ?: return
        try {
            requireSession()
            // El almacén no admite tildes ni signos en el nombre
            val path = "$id/${System.currentTimeMillis()}_${mindMapKey(found.title).replace(Regex("[^a-z0-9]+"), "-").trim('-').take(80).ifEmpty { "documento" }}.pdf"
            supabase.storage.from("study-pdfs").upload(path, file.bytes) { contentType = ContentType.Application.Pdf }
            supabase.from("study_sessions").insert(
                columns("user_id" to id, "type" to MapSource.Pdf.id, "topic" to file.name.take(255), "content" to AppJson.encodeToJsonElement(PdfAnalysis.serializer(), found), "pdf_url" to path, "total_chunks" to found.totalSections),
            )
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            logError("Guardar el PDF en la cuenta", e)
        }
    }

    fun clearPdf() {
        pdf = null
        pdfProblem = null
        analysis = null
        pdfText = ""
        analyzing.error = null
    }

    // ---------- Mapas mentales ----------

    fun mapFromExplanation() {
        val from = explanation ?: return
        build(Build(MapSource.Topic, explainedTopic, explainedTopic, from.material()), force = false)
    }

    fun mapFromPdf() {
        val from = analysis ?: return
        build(Build(MapSource.Pdf, from.fileName, from.title.replace(Regex("[_-]+"), " ").trim(), from.material()), force = false)
    }

    private fun keyOf(source: String, text: String) = "$source:${mindMapKey(text)}"

    /** El guardado de este tema o PDF; si no hay, uno nuevo que se guarda. Con [force], siempre uno nuevo. */
    private fun build(build: Build, force: Boolean) = launch {
        mapping.run("No se pudo generar el mapa mental") {
            val key = keyOf(build.source.id, build.title)
            builds[key] = build
            lastBuild = build
            map = null
            if (!force) savedMaps.find { keyOf(it.source, it.key) == key }?.let { saved -> if (show(saved)) return@run }
            val tree = makeMindMap(build.topic, build.material, detailed = build.source == MapSource.Pdf)
            map = OpenMap(tree, key, null, fromSaved = false)
            try {
                val saved = supabase.from("mind_maps").upsert(
                    columns("user_id" to AuthStore.userId, "source" to build.source.id, "source_key" to mindMapKey(build.title), "title" to build.title.trim().take(200), "tree" to AppJson.encodeToJsonElement(MindMapNode.serializer(), tree)),
                ) {
                    onConflict = "user_id,source,source_key"
                    select(MAP_COLUMNS)
                }.decodeSingle<SavedMap>()
                savedMaps = listOf(saved) + savedMaps.filter { it.id != saved.id }
                map = map?.takeIf { it.tree == tree }?.copy(savedAt = parseInstant(saved.updatedAt)) ?: map
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                logError("Guardar el mapa mental", e)
            }
        }
    }

    fun show(saved: SavedMap): Boolean {
        val tree = mindMapFrom(saved.tree) ?: return false
        mapping.error = null
        map = OpenMap(tree, keyOf(saved.source, saved.key), parseInstant(saved.updatedAt), fromSaved = true)
        return true
    }

    val canRebuildMap get() = map?.let { it.key in builds } == true

    fun rebuildMap() {
        builds[map?.key]?.let { build(it, force = true) }
    }

    fun retryMap() {
        lastBuild?.let { build(it, force = false) }
    }

    suspend fun deleteMap(saved: SavedMap): Boolean = try {
        requireSession()
        supabase.from("mind_maps").delete { filter { eq("id", saved.id) } }
        savedMaps = savedMaps.filter { it.id != saved.id }
        true
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        logError("Borrar el mapa mental", e)
        false
    }

    fun closeMap() {
        map = null
        mapping.error = null
    }

    // ---------- Exámenes ----------

    fun examFromExplanation() {
        explanation?.let { startExam(explainedTopic, "free", it.material()) }
    }

    fun examFromPdf() {
        analysis?.let { startExam(it.fileName, MapSource.Pdf.id, pdfText) }
    }

    private fun startExam(topic: String, source: String, content: String) = launch {
        if (examining.busy) return@launch
        closeExam()
        examining.run("No se pudo generar el examen") {
            val made = Exam(UUID.randomUUID().toString(), topic.take(255), makeExam(topic, content))
            supabase.from("exams").insert(
                columns("id" to made.id, "user_id" to AuthStore.userId, "topic" to made.topic, "source" to source, "questions" to AppJson.encodeToJsonElement(ListSerializer(Question.serializer()), made.questions), "total_points" to made.totalPoints),
            )
            exam = made
            countDown(made)
        }
    }

    private fun countDown(made: Exam) {
        val end = System.currentTimeMillis() + made.seconds * 1000L
        secondsLeft = made.seconds
        clock = launch {
            while (secondsLeft > 0) {
                delay(1000)
                secondsLeft = ((end - System.currentTimeMillis()) / 1000).toInt().coerceIn(0, made.seconds)
            }
            // Se acabó el tiempo: vale lo que haya
            submit()
        }
    }

    fun submit() = launch {
        val current = exam ?: return@launch
        if (submitting || result != null) return@launch
        submitting = true
        submitProblem = null
        val graded = grade(current, answers)
        try {
            requireSession()
            supabase.from("exam_results").insert(
                columns(
                    // El mismo id que el examen: si la respuesta del servidor se pierde, repetir no lo duplica
                    "id" to current.id, "user_id" to AuthStore.userId, "exam_id" to current.id, "score" to graded.score, "percentage" to graded.percentage,
                    "correct_answers" to graded.correct, "incorrect_answers" to graded.details.size - graded.correct,
                    "details" to AppJson.encodeToJsonElement(ListSerializer(AnswerDetail.serializer()), graded.details),
                ),
            )
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if ("duplicate key" !in e.reason) {
                logError("Guardar la nota", e)
                submitProblem = "No se pudo guardar la nota. Revisa tu conexión y vuelve a enviar."
                return@launch
            }
        } finally {
            submitting = false
        }
        result = graded
        clock?.cancel()
        refresh()
    }

    fun review(attempt: Attempt) {
        closeExam()
        exam = attempt.exam
        result = attempt.result
    }

    fun closeExam() {
        clock?.cancel()
        exam = null
        result = null
        answers.clear()
        submitProblem = null
        examining.error = null
    }

    private val MAP_COLUMNS = Columns.raw("id,source,source_key,title,tree,updated_at")
}
