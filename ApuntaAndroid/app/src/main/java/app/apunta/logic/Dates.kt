package app.apunta.logic

import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

private val spanish: Locale = Locale.forLanguageTag("es")

fun Instant.local(zone: ZoneId = ZoneId.systemDefault()): ZonedDateTime = atZone(zone)

/** Java abrevia con punto («vie.», «ene.») y la web no: se quitan los puntos. */
fun ZonedDateTime.text(pattern: String): String =
    DateTimeFormatter.ofPattern(pattern, spanish).format(this).replace(".", "")

fun daysBetween(from: ZonedDateTime, to: ZonedDateTime): Int =
    ChronoUnit.DAYS.between(from.toLocalDate(), to.toLocalDate()).toInt()

/** Apuntada «para hoy» vale hasta que acabe el día, como en la web. */
fun endOfDay(date: LocalDate, zone: ZoneId = ZoneId.systemDefault()): Instant =
    date.atTime(LocalTime.MAX).truncatedTo(ChronoUnit.MILLIS).atZone(zone).toInstant()

fun String.capitalized() = replaceFirstChar { it.titlecase(spanish) }
