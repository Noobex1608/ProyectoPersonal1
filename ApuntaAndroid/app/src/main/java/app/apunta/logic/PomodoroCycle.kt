package app.apunta.logic

import kotlinx.serialization.Serializable

enum class Phase(val label: String, val seconds: Int) {
    Focus("Estudio", 25 * 60),
    ShortBreak("Descanso", 5 * 60),
    LongBreak("Descanso largo", 15 * 60),
}

/** El ciclo de cuatro bloques. Corriendo se guarda la hora de fin, no lo que falta: así no se desfasa con la app cerrada. */
@Serializable
data class PomodoroCycle(
    val phase: Phase = Phase.Focus,
    /** En milisegundos; null en pausa. */
    val endsAt: Long? = null,
    /** Segundos que faltaban al pausar. */
    val remaining: Int = Phase.Focus.seconds,
    /** Bloques de estudio terminados en este ciclo, de 0 a 4. */
    val completed: Int = 0,
    val label: String? = null,
) {
    val running get() = endsAt != null
    val isBreak get() = phase != Phase.Focus
    val started get() = running || remaining < phase.seconds
    val block get() = minOf(completed + if (isBreak) 0 else 1, 4)

    fun left(now: Long): Int = endsAt?.let { ((it - now + 999) / 1000).toInt().coerceIn(0, phase.seconds) } ?: remaining

    fun started(now: Long) = if (running) this else copy(endsAt = now + remaining * 1000L)

    fun paused(now: Long) = copy(remaining = left(now), endsAt = null)

    /** La fase siguiente, en pausa hasta que se pulse Iniciar. */
    fun next(): PomodoroCycle {
        val done = when (phase) {
            Phase.Focus -> completed + 1
            Phase.ShortBreak -> completed
            Phase.LongBreak -> 0
        }
        val following = if (isBreak) Phase.Focus else if (done >= 4) Phase.LongBreak else Phase.ShortBreak
        return copy(phase = following, endsAt = null, remaining = following.seconds, completed = done)
    }

    fun isOver(now: Long) = endsAt != null && endsAt <= now

    fun reset() = PomodoroCycle(label = label)
}

/** Qué decir al pasar a esta fase. */
fun phaseNotice(phase: Phase) = when (phase) {
    Phase.Focus -> "Fin del descanso: vuelve al estudio."
    Phase.ShortBreak -> "Bloque terminado: descansa 5 minutos."
    Phase.LongBreak -> "Ciclo completo: tómate 15 minutos."
}
