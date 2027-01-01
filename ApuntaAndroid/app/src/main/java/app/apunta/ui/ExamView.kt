package app.apunta.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import app.apunta.R
import app.apunta.data.StudyStore
import app.apunta.logic.Exam
import app.apunta.logic.ExamResult
import app.apunta.logic.QuestionType
import app.apunta.logic.answerText
import app.apunta.logic.clock
import app.apunta.logic.scoreLabel

private fun difficultyLabel(difficulty: String) = when (difficulty) {
    "easy" -> "Fácil"
    "hard" -> "Difícil"
    else -> "Media"
}

@Composable
private fun Modifier.examCard(): Modifier {
    val shape = RoundedCornerShape(12.dp)
    return fillMaxWidth().background(colors.surface, shape).border(1.dp, colors.line, shape).padding(1.rem, 0.875.rem)
}

@Composable
fun ExamQuestions(exam: Exam) = Column(verticalArrangement = Arrangement.spacedBy(0.75.rem)) {
    val answers = StudyStore.answers
    val answered = exam.questions.count { !answers[it.id].isNullOrBlank() }
    val left = StudyStore.secondsLeft
    var leaving by remember { mutableStateOf(false) }

    Row(horizontalArrangement = Arrangement.spacedBy(1.rem)) {
        Column(Modifier.weight(1f)) {
            Text(exam.topic, Modifier.semantics { heading() }, fontSize = 1.125.remSp, fontWeight = FontWeight.Bold, lineHeight = 1.3.em)
            Muted("${exam.questions.size} preguntas · ${exam.totalPoints} puntos", Modifier.padding(top = 0.125.rem))
        }
        val ink = if (left < 300) colors.amberInk else colors.gray800
        Row(
            Modifier.background(if (left < 300) colors.amberWash else colors.surfaceMuted, CircleShape).padding(0.5.rem, 0.25.rem).clearAndSetSemantics { contentDescription = "Quedan ${clock(left)}" },
            Arrangement.spacedBy(0.25.rem), Alignment.CenterVertically,
        ) {
            HeroIcon(R.drawable.hi_clock, ink, 1.rem)
            Text(clock(left), fontSize = 0.875.remSp, fontWeight = FontWeight.Bold, color = ink, style = TabularNumbers)
        }
    }
    Row(Modifier.padding(bottom = 0.5.rem), Arrangement.spacedBy(0.75.rem), Alignment.CenterVertically) {
        Bar(answered.toFloat() / exam.questions.size, colors.accentStrong, 4.dp, Modifier.weight(1f))
        Text("$answered de ${exam.questions.size} respondidas", fontSize = 0.75.remSp, color = colors.gray600)
    }
    exam.questions.forEachIndexed { index, question ->
        Column(Modifier.examCard()) {
            Text("${index + 1}. ${question.question}", fontWeight = FontWeight.SemiBold, lineHeight = 1.45.em)
            Text("${question.points} pts · ${difficultyLabel(question.difficulty)}", Modifier.padding(top = 0.25.rem, bottom = 0.75.rem), fontSize = 0.75.remSp, color = colors.gray600)
            val options = when (question.type) {
                QuestionType.Choice -> question.options.map { it to it }
                QuestionType.TrueFalse -> listOf("true" to "Verdadero", "false" to "Falso")
                else -> emptyList()
            }
            if (options.isNotEmpty()) Column(Modifier.selectableGroup(), Arrangement.spacedBy(0.375.rem)) {
                for ((value, label) in options) AnswerOption(label, answers[question.id] == value) { answers[question.id] = value }
            } else AppTextField(
                answers[question.id].orEmpty(), { answers[question.id] = it }, "Respuesta a la pregunta ${index + 1}", Modifier.fillMaxWidth(),
                if (question.type == QuestionType.Essay) "Desarrolla tu respuesta" else "Tu respuesta", padding = PaddingValues(0.75.rem),
                singleLine = question.type != QuestionType.Essay, minLines = if (question.type == QuestionType.Essay) 5 else 1,
                keyboard = KeyboardOptions(KeyboardCapitalization.Sentences),
            )
        }
    }
    StudyStore.submitProblem?.let { Note(it, Tone.Error) }
    Row(Modifier.fillMaxWidth().padding(top = 0.25.rem), Arrangement.spacedBy(0.5.rem), Alignment.CenterVertically) {
        AppButton("Salir", ButtonKind.Ghost) { if (answered > 0) leaving = true else StudyStore.closeExam() }
        Box(Modifier.weight(1f))
        if (answered < exam.questions.size) Muted("Te faltan ${exam.questions.size - answered}")
        AiButton(
            if (StudyStore.submitting) "Corrigiendo…" else "Enviar y corregir", StudyStore.submitting, icon = R.drawable.hi_check_circle,
            enabled = answered == exam.questions.size || left == 0,
        ) { StudyStore.submit() }
    }
    if (leaving) ConfirmDialog(
        "¿Salir del examen?", "${if (answered == 1) "Perderás la respuesta que llevas." else "Perderás las $answered respuestas que llevas."} La nota no se guardará.",
        "Salir sin guardar", onCancel = { leaving = false },
    ) {
        leaving = false
        StudyStore.closeExam()
    }
}

@Composable
private fun AnswerOption(label: String, chosen: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(8.dp)
    Row(
        Modifier.fillMaxWidth().clip(shape).background(if (chosen) colors.accentWash else colors.surface).border(1.dp, if (chosen) colors.accentTint else colors.gray300, shape)
            .selectable(chosen, role = Role.RadioButton, onClick = onClick).heightIn(min = 44.dp).padding(0.75.rem, 0.5.rem),
        Arrangement.spacedBy(0.625.rem), Alignment.CenterVertically,
    ) {
        Box(Modifier.size(1.125.rem).border(if (chosen) 5.dp else 1.5.dp, if (chosen) colors.accentStrong else colors.gray400, CircleShape))
        Text(label, fontSize = 0.875.remSp, lineHeight = 1.45.em, color = if (chosen) colors.accentInk else colors.gray800, fontWeight = if (chosen) FontWeight.SemiBold else null)
    }
}

@Composable
fun ExamReview(exam: Exam, result: ExamResult) = Column {
    val (fill, line, ink) = when (scoreTone(result.percentage)) {
        ChipTone.Good -> Triple(colors.successWash, colors.successTint, colors.successInk)
        ChipTone.Soon -> Triple(colors.amberWash, colors.amberTint, colors.amberInk)
        else -> Triple(colors.errorWash, colors.errorTint, colors.errorInk)
    }
    val shape = RoundedCornerShape(12.dp)
    Row(
        Modifier.fillMaxWidth().background(fill, shape).border(1.dp, line, shape).padding(1.125.rem, 1.rem).semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
        Arrangement.spacedBy(1.rem), Alignment.CenterVertically,
    ) {
        Row(verticalAlignment = Alignment.Bottom) {
            Text("${result.percentage}", Modifier.alignByBaseline(), color = ink, fontSize = 3.remSp, fontWeight = FontWeight.ExtraBold, lineHeight = 1.em, letterSpacing = (-0.03).em)
            Text("%", Modifier.alignByBaseline(), color = ink, fontSize = 1.25.remSp, fontWeight = FontWeight.Bold)
        }
        Column {
            Text(scoreLabel(result.percentage), color = ink, fontWeight = FontWeight.Bold)
            Text("${result.correct} de ${result.details.size} correctas", color = ink, fontSize = 0.875.remSp)
        }
    }
    Text("Revisión", Modifier.padding(top = 1.5.rem, bottom = 0.625.rem).semantics { heading() }, fontWeight = FontWeight.Bold)
    Column(verticalArrangement = Arrangement.spacedBy(0.625.rem)) {
        result.details.forEachIndexed { index, detail ->
            val question = exam.questions.find { it.id == detail.questionId }
            Column(Modifier.examCard()) {
                Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                    Text("Pregunta ${index + 1}", fontSize = 0.75.remSp, fontWeight = FontWeight.SemiBold, color = colors.gray600)
                    val mark = if (detail.isCorrect) colors.successInk else colors.errorInk
                    Row(
                        Modifier.background(if (detail.isCorrect) colors.successWash else colors.errorWash, CircleShape).padding(0.4375.rem, 0.125.rem),
                        Arrangement.spacedBy(0.25.rem), Alignment.CenterVertically,
                    ) {
                        HeroIcon(if (detail.isCorrect) R.drawable.hi_check_circle else R.drawable.hi_x_circle, mark, 0.875.rem)
                        Text(if (detail.isCorrect) "Correcta" else "Incorrecta", fontSize = 0.75.remSp, fontWeight = FontWeight.SemiBold, color = mark)
                    }
                }
                Text(question?.question ?: "Pregunta no disponible", Modifier.padding(top = 0.375.rem, bottom = 0.5.rem), fontWeight = FontWeight.SemiBold, lineHeight = 1.45.em)
                Muted("Tu respuesta")
                Text(answerText(detail.userAnswer).ifBlank { "Sin responder" }, fontSize = 0.875.remSp, color = colors.gray800)
                if (!detail.isCorrect) {
                    Muted("Correcta", Modifier.padding(top = 0.25.rem))
                    Text(answerText(detail.correctAnswer), fontSize = 0.875.remSp, fontWeight = FontWeight.SemiBold, color = colors.successInk)
                }
                if (!question?.explanation.isNullOrBlank()) Row(
                    Modifier.padding(top = 0.625.rem).fillMaxWidth().background(colors.gray50, RoundedCornerShape(8.dp)).padding(0.625.rem, 0.5.rem), Arrangement.spacedBy(0.5.rem),
                ) {
                    HeroIcon(R.drawable.hi_light_bulb, colors.amberInk, 1.rem, Modifier.padding(top = 0.125.rem))
                    Text(rich(question!!.explanation), fontSize = 0.875.remSp, lineHeight = 1.55.em, color = colors.gray700)
                }
            }
        }
    }
    AiButton("Cerrar revisión", modifier = Modifier.padding(top = 1.rem).align(Alignment.End), icon = R.drawable.hi_check) { StudyStore.closeExam() }
}
