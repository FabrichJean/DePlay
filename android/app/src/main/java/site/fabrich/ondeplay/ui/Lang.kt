package site.fabrich.ondeplay.ui

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import site.fabrich.ondeplay.R
import java.util.Locale

/** Réglages d'affichage : langue (en / fr) et thème (system / light / dark), mémorisés sur l'appareil. */
object Prefs {
    var lang by mutableStateOf("en")
    var theme by mutableStateOf("system")
    private var store: android.content.SharedPreferences? = null

    fun load(context: Context) {
        val prefs = context.getSharedPreferences("display", Context.MODE_PRIVATE)
        store = prefs
        lang = prefs.getString("lang", null) ?: if (Locale.getDefault().language == "fr") "fr" else "en"
        theme = prefs.getString("theme", null) ?: "system"
        Tr.load(context)
    }

    fun chooseLang(value: String) { lang = value; store?.edit()?.putString("lang", value)?.apply() }
    fun chooseTheme(value: String) { theme = value; store?.edit()?.putString("theme", value)?.apply() }
}

/**
 * Traduction : les textes de l'application sont écrits en anglais et servent de clé.
 * En français : phrase exacte, sinon modèle à trous (« Delete {0}? ») pour les textes composés à l'exécution.
 */
object Tr {
    private var dict: Map<String, String> = emptyMap()
    private var templates: List<Triple<Regex, String, List<Int>>> = emptyList()
    private val cache = HashMap<String, String>()
    private val ago = listOf(
        Regex("^just now$") to { _: MatchResult -> "à l’instant" },
        Regex("^(\\d+)s ago$") to { m: MatchResult -> "il y a ${m.groupValues[1]} s" },
        Regex("^(\\d+)m ago$") to { m: MatchResult -> "il y a ${m.groupValues[1]} min" },
        Regex("^(\\d+)h ago$") to { m: MatchResult -> "il y a ${m.groupValues[1]} h" },
        Regex("^(\\d+)d ago$") to { m: MatchResult -> "il y a ${m.groupValues[1]} j" },
        Regex("^(\\d+)mo ago$") to { m: MatchResult -> "il y a ${m.groupValues[1]} mois" },
        Regex("^in (.+)$") to { m: MatchResult -> "dans ${m.groupValues[1]}" },
        Regex("^never$") to { _: MatchResult -> "jamais" },
    )

    fun load(context: Context) {
        val text = context.resources.openRawResource(R.raw.i18n_fr).bufferedReader().use { it.readText() }
        val map = (Json.parseToJsonElement(text) as JsonObject).mapValues { (it.value as JsonPrimitive).content }
        dict = map
        templates = map.filterKeys { it.contains("{0}") }.map { (key, value) ->
            val order = ArrayList<Int>()
            val pattern = StringBuilder("^")
            Regex("\\{(\\d)\\}").let { holder ->
                var last = 0
                for (m in holder.findAll(key)) {
                    pattern.append(quote(key.substring(last, m.range.first)))
                    pattern.append("(.+?)")
                    order.add(m.groupValues[1].toInt())
                    last = m.range.last + 1
                }
                pattern.append(quote(key.substring(last)))
            }
            pattern.append("$")
            Triple(Regex(pattern.toString(), RegexOption.DOT_MATCHES_ALL), value, order)
        }.sortedByDescending { it.first.pattern.length }
    }

    /** Échappe un texte pour une expression régulière (le moteur d'Android refuse \\Q…\\E vide) */
    private fun quote(text: String): String = buildString { for (c in text) { if (!c.isLetterOrDigit() && c != ' ' && c.code < 128) append('\\'); append(c) } }

    fun translate(text: String): String {
        if (Prefs.lang != "fr" || text.isEmpty()) return text
        cache[text]?.let { return it }
        val lead = text.takeWhile { it.isWhitespace() }
        val trail = text.takeLastWhile { it.isWhitespace() }
        val core = text.trim()
        val out = lookup(core)?.let { lead + it + trail } ?: text
        if (cache.size < 4000) cache[text] = out
        return out
    }

    private fun lookup(core: String): String? {
        dict[core]?.let { return it }
        for ((regex, value, order) in templates) {
            val m = regex.matchEntire(core) ?: continue
            var result = value
            order.forEachIndexed { i, index -> result = result.replace("{$index}", lookup(m.groupValues[i + 1]) ?: m.groupValues[i + 1]) }
            return result
        }
        for ((regex, build) in ago) regex.find(core)?.let { return build(it) }
        // Textes composés « Live · 42m ago » : chaque morceau est traduit à part
        if (core.contains(" · ")) {
            val parts = core.split(" · ")
            val done = parts.map { lookup(it) }
            if (done.any { it != null }) return parts.indices.joinToString(" · ") { done[it] ?: parts[it] }
        }
        return null
    }
}

/** Texte localisé : à utiliser partout à la place de Text de Material */
fun tr(text: String): String = Tr.translate(text)
