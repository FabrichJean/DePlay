package site.fabrich.ondeplay.ui

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale

fun compact(n: Long): String = when {
    n >= 1_000_000_000 -> trim(n / 1_000_000_000.0) + "B"
    n >= 1_000_000 -> trim(n / 1_000_000.0) + "M"
    n >= 10_000 -> trim(n / 1_000.0) + "k"
    n >= 1_000 -> String.format(Locale.US, "%,d", n)
    else -> n.toString()
}

private fun trim(v: Double): String = if (v >= 100) v.toLong().toString() else String.format(Locale.US, "%.1f", v).removeSuffix(".0")

fun bytes(n: Long): String {
    if (n < 1024) return "$n B"
    val units = arrayOf("KB", "MB", "GB", "TB")
    var v = n.toDouble()
    var i = -1
    while (v >= 1024 && i < units.lastIndex) { v /= 1024; i++ }
    return (if (v >= 100) v.toLong().toString() else String.format(Locale.US, "%.1f", v).removeSuffix(".0")) + " " + units[i]
}

fun relative(iso: String?): String {
    if (iso.isNullOrBlank()) return ""
    val then = runCatching { Instant.parse(iso) }.getOrNull() ?: return ""
    val s = Duration.between(then, Instant.now()).seconds
    return when {
        s < 10 -> "just now"
        s < 60 -> "${s}s ago"
        s < 3600 -> "${s / 60}m ago"
        s < 86_400 -> "${s / 3600}h ago"
        s < 86_400 * 30 -> "${s / 86_400}d ago"
        else -> "${s / (86_400 * 30)}mo ago"
    }
}

fun host(url: String): String = url.removePrefix("https://").removePrefix("http://").trimEnd('/')

/** « 2026-10-26 » → « Mon 26 Oct » */
fun dayLabel(day: String): String = runCatching {
    val d = LocalDate.parse(day)
    "${d.dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.ENGLISH)} ${d.dayOfMonth} ${d.month.getDisplayName(TextStyle.SHORT, Locale.ENGLISH)}"
}.getOrDefault(day)

fun greeting(hour: Int): String = when (hour) {
    in 5..11 -> "Good morning"
    in 12..17 -> "Good afternoon"
    else -> "Good evening"
}
