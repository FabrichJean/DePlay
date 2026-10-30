package site.fabrich.ondeplay.ui.screens.manage

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import site.fabrich.ondeplay.ui.components.Field
import site.fabrich.ondeplay.ui.components.SecondaryButton
import site.fabrich.ondeplay.ui.components.pressable
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.T

data class EnvVar(val key: String, val value: String)

private val KEY = Regex("^[A-Za-z_][A-Za-z0-9_]*$")

/** Premier problème de la liste (mêmes règles que le serveur), ou null */
fun envError(vars: List<EnvVar>): String? {
    if (vars.size > 50) return "Up to 50 variables."
    val seen = HashSet<String>()
    for ((key, value) in vars) {
        if (key.isBlank()) return "Every variable needs a name."
        if (!KEY.matches(key)) return "\"$key\": use letters, digits and underscores, not starting with a digit."
        if (key in setOf("PATH", "HOME", "LANG", "CI", "HOSTNAME", "NODE_OPTIONS", "LD_PRELOAD", "LD_LIBRARY_PATH") || key.startsWith("npm_config_") || key.startsWith("GIT_")) return "\"$key\" is reserved."
        if (!seen.add(key)) return "\"$key\" is defined twice."
        if (value.length > 4096) return "\"$key\": value is too long."
    }
    return null
}

/** Liste de variables d'environnement : valeurs masquées jusqu'à ce qu'on les affiche */
@Composable
fun EnvEditor(vars: List<EnvVar>, onChange: (List<EnvVar>) -> Unit, modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        vars.forEachIndexed { i, v ->
            var shown by remember(i) { mutableStateOf(v.value.isEmpty()) }
            Row(verticalAlignment = Alignment.Top) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Field(v.key, { onChange(vars.toMutableList().also { l -> l[i] = v.copy(key = it.trim()) }) }, placeholder = "NAME", mono = true)
                    Field(
                        v.value, { onChange(vars.toMutableList().also { l -> l[i] = v.copy(value = it) }) }, placeholder = "value", mono = true, secret = !shown,
                        trailing = {
                            Box(Modifier.size(40.dp).clip(CircleShape).pressable { shown = !shown }, contentAlignment = Alignment.Center) {
                                Icon(if (shown) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility, if (shown) "Hide" else "Show", Modifier.size(18.dp), tint = C.muted)
                            }
                        },
                    )
                }
                Spacer(Modifier.width(8.dp))
                Box(Modifier.padding(top = 6.dp).size(38.dp).clip(CircleShape).border(1.dp, C.border, CircleShape).pressable { onChange(vars.toMutableList().also { l -> l.removeAt(i) }) }, contentAlignment = Alignment.Center) {
                    Icon(Icons.Rounded.Close, "Remove", Modifier.size(16.dp), tint = C.muted)
                }
            }
            if (i < vars.lastIndex) Box(Modifier.fillMaxWidth().height(1.dp).border(0.dp, C.border))
        }
        if (vars.isEmpty()) Text("No variables yet. They are available to the build and, for web services, to the running server.", style = T.small, color = C.muted)
        SecondaryButton("Add a variable", { onChange(vars + EnvVar("", "")) }, Modifier.fillMaxWidth(), icon = Icons.Rounded.Add)
    }
}
