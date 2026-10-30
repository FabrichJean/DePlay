package site.fabrich.ondeplay.data

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.longOrNull

// Lecture tolérante des réponses de l'API pour les écrans d'administration et de gestion : un champ absent
// ou d'un autre type donne une valeur neutre, jamais une exception.

val JsonElement?.obj: JsonObject get() = this as? JsonObject ?: JsonObject(emptyMap())
val JsonElement?.list: List<JsonElement> get() = (this as? JsonArray)?.toList() ?: emptyList()
val JsonElement?.objects: List<JsonObject> get() = list.mapNotNull { it as? JsonObject }

fun JsonObject.child(key: String): JsonObject = this[key].obj
fun JsonObject.items(key: String): List<JsonObject> = this[key].objects
fun JsonObject.str(key: String, default: String = ""): String = (this[key] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.contentOrNull ?: default
fun JsonObject.strOrNull(key: String): String? = (this[key] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.contentOrNull
fun JsonObject.long(key: String, default: Long = 0): Long = (this[key] as? JsonPrimitive)?.let { it.longOrNull ?: it.doubleOrNull?.toLong() } ?: default
fun JsonObject.int(key: String, default: Int = 0): Int = long(key, default.toLong()).toInt()
fun JsonObject.dbl(key: String): Double? = (this[key] as? JsonPrimitive)?.doubleOrNull
fun JsonObject.bool(key: String, default: Boolean = false): Boolean = (this[key] as? JsonPrimitive)?.booleanOrNull ?: default
fun JsonObject.strings(key: String): List<String> = this[key].list.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }

/** Corps JSON : obj("name" to "x", "n" to 3, "flag" to true, "nothing" to null) */
fun obj(vararg pairs: Pair<String, Any?>): JsonObject = buildJsonObject {
    for ((key, value) in pairs) {
        put(key, when (value) {
            null -> JsonNull
            is JsonElement -> value
            is Boolean -> JsonPrimitive(value)
            is Number -> JsonPrimitive(value)
            else -> JsonPrimitive(value.toString())
        })
    }
}
