package site.fabrich.ondeplay.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import site.fabrich.ondeplay.ui.Prefs
import site.fabrich.ondeplay.ui.Text
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.Shapes
import site.fabrich.ondeplay.ui.theme.T

private val THEMES = listOf("system", "light", "dark")

/** Thème et langue de l'application, dans le compte */
@Composable
fun DisplayPrefsPanel() {
    Panel(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Theme", style = T.smallMedium, color = C.muted)
            Segmented(listOf("System", "Light", "Dark"), THEMES.indexOf(Prefs.theme).coerceAtLeast(0), { Prefs.chooseTheme(THEMES[it]) })
            Text("Language", style = T.smallMedium, color = C.muted, modifier = Modifier.padding(top = 4.dp))
            Segmented(listOf("English", "Français"), if (Prefs.lang == "fr") 1 else 0, { Prefs.chooseLang(if (it == 1) "fr" else "en") })
        }
    }
}

/** Raccourcis de l'écran de connexion : thème (clair/sombre) et langue (EN / FR) */
@Composable
fun QuickPrefs(modifier: Modifier = Modifier) {
    val tick = rememberTick()
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Pill(if (C.light) "Light" else "Dark") { tick(); Prefs.chooseTheme(if (C.light) "dark" else "light") }
        Pill(if (Prefs.lang == "fr") "FR" else "EN") { tick(); Prefs.chooseLang(if (Prefs.lang == "fr") "en" else "fr") }
    }
}

@Composable
private fun Pill(label: String, onClick: () -> Unit) {
    Text(
        label, style = T.label, color = C.muted,
        modifier = Modifier.background(C.surface, Shapes.pill).border(1.dp, C.border, Shapes.pill).pressable(onClick = onClick).padding(horizontal = 12.dp, vertical = 7.dp),
    )
}
