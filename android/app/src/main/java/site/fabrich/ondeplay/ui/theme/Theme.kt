package site.fabrich.ondeplay.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import site.fabrich.ondeplay.ui.Prefs
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.material3.LocalContentColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import site.fabrich.ondeplay.R

/**
 * Mêmes jetons que la console web (assets/css/main.css) : sombre ou clair. Les couleurs sont lues à chaque
 * composition (light est un état Compose) : changer de thème redessine tout l'écran.
 */
object C {
    var light by mutableStateOf(false)

    val bg get() = if (light) Color(0xFFF4F4F6) else Color(0xFF050506)
    val surface get() = if (light) Color(0xFFFFFFFF) else Color(0xFF0B0B0D)
    val surfaceHi get() = if (light) Color(0xFFEFEFF3) else Color(0xFF111114)
    val border get() = if (light) Color(0xFFE3E3E8) else Color(0xFF1B1B1F)
    val borderStrong get() = if (light) Color(0xFFCFCFD6) else Color(0xFF2A2A30)
    val text get() = if (light) Color(0xFF17171A) else Color(0xFFF2F2F2)
    val muted get() = if (light) Color(0xFF5F5F69) else Color(0xFF8B8B93)
    val subtle get() = if (light) Color(0xFF8D8D96) else Color(0xFF54545C)

    val primary get() = if (light) Color(0xFF2563EB) else Color(0xFF3B82F6)
    val primaryText get() = if (light) Color(0xFF1D4ED8) else Color(0xFF8DB8FF)
    val cyan = Color(0xFF06B6D4)
    val ok get() = if (light) Color(0xFF0F9F6E) else Color(0xFF22C78A)
    val warn get() = if (light) Color(0xFFB45309) else Color(0xFFF59E0B)
    val danger get() = if (light) Color(0xFFDC2626) else Color(0xFFF87171)

    val brand = Brush.linearGradient(listOf(Color(0xFF3B82F6), cyan))
}

val Inter = FontFamily(
    Font(R.font.inter_400, FontWeight.Normal),
    Font(R.font.inter_500, FontWeight.Medium),
    Font(R.font.inter_600, FontWeight.SemiBold),
    Font(R.font.inter_700, FontWeight.Bold),
)

val Mono = FontFamily(
    Font(R.font.jetbrains_mono_400, FontWeight.Normal),
    Font(R.font.jetbrains_mono_500, FontWeight.Medium),
)

object T {
    val display = TextStyle(fontFamily = Inter, fontWeight = FontWeight.Bold, fontSize = 32.sp, lineHeight = 38.sp, letterSpacing = (-0.8).sp)
    val title = TextStyle(fontFamily = Inter, fontWeight = FontWeight.Bold, fontSize = 28.sp, lineHeight = 34.sp, letterSpacing = (-0.6).sp)
    val heading = TextStyle(fontFamily = Inter, fontWeight = FontWeight.SemiBold, fontSize = 17.sp, lineHeight = 22.sp, letterSpacing = (-0.2).sp)
    val body = TextStyle(fontFamily = Inter, fontWeight = FontWeight.Normal, fontSize = 15.sp, lineHeight = 22.sp, letterSpacing = (-0.1).sp)
    val bodyMedium = body.copy(fontWeight = FontWeight.Medium)
    val bodySemi = body.copy(fontWeight = FontWeight.SemiBold)
    val small = TextStyle(fontFamily = Inter, fontWeight = FontWeight.Normal, fontSize = 13.sp, lineHeight = 18.sp)
    val smallMedium = small.copy(fontWeight = FontWeight.Medium)
    val caption = TextStyle(fontFamily = Inter, fontWeight = FontWeight.Medium, fontSize = 11.sp, lineHeight = 14.sp, letterSpacing = 0.6.sp)
    val label = TextStyle(fontFamily = Inter, fontWeight = FontWeight.SemiBold, fontSize = 12.sp, lineHeight = 16.sp, letterSpacing = 0.2.sp)
    val mono = TextStyle(fontFamily = Mono, fontWeight = FontWeight.Normal, fontSize = 13.sp, lineHeight = 18.sp)
    val monoSmall = TextStyle(fontFamily = Mono, fontWeight = FontWeight.Normal, fontSize = 12.sp, lineHeight = 17.sp)
    val monoMedium = TextStyle(fontFamily = Mono, fontWeight = FontWeight.Medium, fontSize = 13.sp, lineHeight = 18.sp)
    val metric = TextStyle(fontFamily = Mono, fontWeight = FontWeight.Medium, fontSize = 26.sp, lineHeight = 30.sp, letterSpacing = (-0.8).sp)
    val metricLarge = TextStyle(fontFamily = Mono, fontWeight = FontWeight.Medium, fontSize = 34.sp, lineHeight = 38.sp, letterSpacing = (-1.2).sp)
}

object Shapes {
    val card = RoundedCornerShape(16.dp)
    val tile = RoundedCornerShape(12.dp)
    val pill = RoundedCornerShape(50)
}

@Composable
fun DeplayTheme(content: @Composable () -> Unit) {
    val systemDark = isSystemInDarkTheme()
    val light = when (Prefs.theme) { "light" -> true; "dark" -> false; else -> !systemDark }
    C.light = light
    MaterialTheme(
        colorScheme = if (light) lightColorScheme(
                primary = C.primary, onPrimary = Color.White,
                background = C.bg, onBackground = C.text,
                surface = C.surface, onSurface = C.text,
                surfaceVariant = C.surfaceHi, onSurfaceVariant = C.muted,
                outline = C.border, error = C.danger,
        ) else darkColorScheme(
                primary = C.primary, onPrimary = Color.White,
                background = C.bg, onBackground = C.text,
                surface = C.surface, onSurface = C.text,
                surfaceVariant = C.surfaceHi, onSurfaceVariant = C.muted,
            outline = C.border, error = C.danger,
        ),
    ) {
        CompositionLocalProvider(LocalContentColor provides C.text) {
            ProvideTextStyle(T.body, content)
        }
    }
}
