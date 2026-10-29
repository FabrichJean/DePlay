package site.fabrich.ondeplay.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.WifiOff
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import kotlinx.coroutines.delay
import site.fabrich.ondeplay.App
import site.fabrich.ondeplay.Toast
import site.fabrich.ondeplay.ToastKind
import site.fabrich.ondeplay.data.Project
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.Shapes
import site.fabrich.ondeplay.ui.theme.T

// ---------- Interaction ----------

/** Appui : le composant s'enfonce légèrement (ressort) au lieu d'une vague de ripple */
@OptIn(ExperimentalFoundationApi::class)
fun Modifier.pressable(
    enabled: Boolean = true,
    haptic: Boolean = false,
    onLongClick: (() -> Unit)? = null,
    onClick: () -> Unit,
): Modifier = composed {
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) 0.97f else 1f, spring(dampingRatio = 0.7f, stiffness = Spring.StiffnessMedium), label = "press")
    val feedback = LocalHapticFeedback.current
    this
        .graphicsLayer { scaleX = scale; scaleY = scale }
        .combinedClickable(
            interactionSource = source,
            indication = null,
            enabled = enabled,
            onLongClick = onLongClick?.let { handler -> { feedback.performHapticFeedback(HapticFeedbackType.LongPress); handler() } },
            onClick = { if (haptic) feedback.performHapticFeedback(HapticFeedbackType.TextHandleMove); onClick() },
        )
}

@Composable
fun rememberTick(): () -> Unit {
    val feedback = LocalHapticFeedback.current
    return { feedback.performHapticFeedback(HapticFeedbackType.TextHandleMove) }
}

// ---------- Surfaces ----------

@Composable
fun Panel(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    onLongClick: (() -> Unit)? = null,
    shape: RoundedCornerShape = Shapes.card,
    color: Color = C.surface,
    borderColor: Color = C.border,
    content: @Composable BoxScope.() -> Unit,
) {
    val base = modifier.clip(shape).background(color, shape).border(BorderStroke(1.dp, borderColor), shape)
    Box(if (onClick != null) base.pressable(onLongClick = onLongClick, onClick = onClick) else base, content = content)
}

@Composable
fun Hairline(modifier: Modifier = Modifier) {
    Box(modifier.fillMaxWidth().height(1.dp).background(C.border))
}

@Composable
fun SectionHeader(title: String, modifier: Modifier = Modifier, action: String? = null, onAction: (() -> Unit)? = null) {
    Row(modifier.fillMaxWidth().padding(top = 12.dp, bottom = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(title, style = T.heading, color = C.text, modifier = Modifier.weight(1f))
        if (action != null && onAction != null) {
            Text(action, style = T.smallMedium, color = C.primary, modifier = Modifier.pressable(onClick = onAction).padding(vertical = 4.dp, horizontal = 2.dp))
        }
    }
}

// ---------- Statuts ----------

data class StatusStyle(val label: String, val color: Color, val pulsing: Boolean = false)

fun statusStyle(status: String): StatusStyle = when (status) {
    "live" -> StatusStyle("Live", C.ok)
    "deployed" -> StatusStyle("Deployed", C.ok)
    "building" -> StatusStyle("Building", C.primary, pulsing = true)
    "attention" -> StatusStyle("Attention", C.warn)
    "failed" -> StatusStyle("Failed", C.danger)
    "suspended" -> StatusStyle("Suspended", C.danger)
    else -> StatusStyle(status.replaceFirstChar { it.uppercase() }, C.muted)
}

@Composable
fun PulseDot(color: Color, pulsing: Boolean, size: Dp = 8.dp, modifier: Modifier = Modifier) {
    val transition = rememberInfiniteTransition(label = "pulse")
    val ring by transition.animateFloat(0f, 1f, infiniteRepeatable(tween(1600, easing = FastOutSlowInEasing)), label = "ring")
    Box(modifier.size(size * 2.6f), contentAlignment = Alignment.Center) {
        if (pulsing) {
            Box(Modifier.size(size).scale(1f + ring * 1.6f).alpha((1f - ring) * 0.55f).background(color, CircleShape))
        }
        Box(Modifier.size(size).background(color, CircleShape))
    }
}

@Composable
fun StatusPill(status: String, modifier: Modifier = Modifier) {
    val style = statusStyle(status)
    Row(
        modifier.clip(Shapes.pill).background(style.color.copy(alpha = 0.12f)).padding(start = 4.dp, end = 10.dp, top = 3.dp, bottom = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        PulseDot(style.color, style.pulsing, size = 6.dp, modifier = Modifier.size(16.dp))
        Text(style.label, style = T.label, color = style.color)
    }
}

// ---------- Charts ----------

@Composable
fun Sparkline(values: List<Double>, color: Color, modifier: Modifier = Modifier, fill: Boolean = true, strokeWidth: Dp = 1.6.dp) {
    val progress by animateFloatAsState(1f, tween(700, easing = FastOutSlowInEasing), label = "spark")
    Canvas(modifier) {
        val v = if (values.size < 2) listOf(0.0, 0.0) else values
        val max = v.max().coerceAtLeast(1.0)
        val pad = strokeWidth.toPx()
        val stepX = size.width / (v.size - 1)
        fun y(value: Double) = size.height - pad - (value / max).toFloat() * (size.height - 2 * pad) * progress
        val line = Path().apply {
            moveTo(0f, y(v[0]))
            for (i in 1 until v.size) {
                val x0 = (i - 1) * stepX
                val x1 = i * stepX
                val cx = (x0 + x1) / 2
                cubicTo(cx, y(v[i - 1]), cx, y(v[i]), x1, y(v[i]))
            }
        }
        if (fill) {
            val area = Path().apply { addPath(line); lineTo(size.width, size.height); lineTo(0f, size.height); close() }
            drawPath(area, Brush.verticalGradient(listOf(color.copy(alpha = 0.26f), Color.Transparent)))
        }
        val flat = values.none { it > 0 }
        drawPath(line, if (flat) C.borderStrong else color, style = Stroke(width = strokeWidth.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

// ---------- Squelettes ----------

@Composable
fun Skeleton(modifier: Modifier = Modifier, shape: RoundedCornerShape = RoundedCornerShape(8.dp)) {
    val transition = rememberInfiniteTransition(label = "shimmer")
    val x by transition.animateFloat(-1f, 2f, infiniteRepeatable(tween(1300, easing = LinearEasing), RepeatMode.Restart), label = "x")
    Box(
        modifier.clip(shape).background(
            Brush.horizontalGradient(
                listOf(C.surfaceHi, Color(0xFF1A1A1F), C.surfaceHi),
                startX = x * 600f, endX = x * 600f + 500f,
            ),
        ),
    )
}

// ---------- Boutons et puces ----------

@Composable
fun PrimaryButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, icon: ImageVector? = null, loading: Boolean = false, enabled: Boolean = true) {
    val alpha by animateFloatAsState(if (enabled) 1f else 0.45f, label = "btn")
    Row(
        modifier.alpha(alpha).height(50.dp).clip(Shapes.tile).background(C.brand, Shapes.tile)
            .pressable(enabled = enabled && !loading, haptic = true, onClick = onClick).padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        if (loading) {
            CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
        } else {
            if (icon != null) { Icon(icon, null, Modifier.size(18.dp), tint = Color.White); Spacer(Modifier.width(8.dp)) }
            Text(text, style = T.bodySemi, color = Color.White)
        }
    }
}

@Composable
fun SecondaryButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, icon: ImageVector? = null, tint: Color = C.text, enabled: Boolean = true) {
    Row(
        modifier.alpha(if (enabled) 1f else 0.45f).height(50.dp).clip(Shapes.tile).background(C.surfaceHi, Shapes.tile).border(1.dp, C.borderStrong, Shapes.tile)
            .pressable(enabled = enabled, haptic = true, onClick = onClick).padding(horizontal = 18.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) { Icon(icon, null, Modifier.size(18.dp), tint = tint); Spacer(Modifier.width(8.dp)) }
        Text(text, style = T.bodySemi, color = tint, maxLines = 1)
    }
}

@Composable
fun FilterChip(label: String, selected: Boolean, onClick: () -> Unit, count: Int? = null) {
    val bg by animateColorAsState(if (selected) C.primary.copy(alpha = 0.14f) else C.surface, tween(160), label = "chipbg")
    val line by animateColorAsState(if (selected) C.primary.copy(alpha = 0.5f) else C.border, tween(160), label = "chipline")
    val fg by animateColorAsState(if (selected) Color(0xFF8DB8FF) else C.muted, tween(160), label = "chipfg")
    Row(
        Modifier.clip(Shapes.pill).background(bg, Shapes.pill).border(1.dp, line, Shapes.pill)
            .pressable(haptic = true, onClick = onClick).padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, style = T.smallMedium, color = fg)
        if (count != null) { Spacer(Modifier.width(6.dp)); Text(count.toString(), style = T.monoSmall, color = fg.copy(alpha = 0.7f)) }
    }
}

/** Contrôle segmenté : une seule sélection, l'option choisie se détache en surbrillance */
@Composable
fun Segmented(options: List<String>, selected: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier) {
    val tick = rememberTick()
    Row(modifier.clip(Shapes.tile).background(C.surface, Shapes.tile).border(1.dp, C.border, Shapes.tile).padding(3.dp)) {
        options.forEachIndexed { index, label ->
            val on = index == selected
            val bg by animateColorAsState(if (on) C.surfaceHi else Color.Transparent, tween(160), label = "seg")
            val fg by animateColorAsState(if (on) C.text else C.muted, tween(160), label = "segfg")
            Box(
                Modifier.weight(1f).clip(RoundedCornerShape(9.dp)).background(bg).then(if (on) Modifier.border(1.dp, C.borderStrong, RoundedCornerShape(9.dp)) else Modifier)
                    .pressable { if (!on) { tick(); onSelect(index) } }.padding(vertical = 8.dp),
                contentAlignment = Alignment.Center,
            ) { Text(label, style = T.smallMedium, color = fg) }
        }
    }
}

@Composable
fun IconTile(icon: ImageVector, tint: Color, modifier: Modifier = Modifier, size: Dp = 38.dp) {
    Box(
        modifier.size(size).clip(Shapes.tile).background(tint.copy(alpha = 0.12f), Shapes.tile).border(1.dp, tint.copy(alpha = 0.22f), Shapes.tile),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, null, Modifier.size(size * 0.5f), tint = tint) }
}

@Composable
fun RoundIconButton(icon: ImageVector, description: String, onClick: () -> Unit, modifier: Modifier = Modifier, tint: Color = C.text) {
    Box(
        modifier.size(40.dp).clip(CircleShape).background(Color(0xCC0B0B0D), CircleShape).border(1.dp, C.border, CircleShape)
            .pressable(haptic = true, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, description, Modifier.size(20.dp), tint = tint) }
}

// ---------- Projets ----------

private fun hueOf(name: String): Float = (name.fold(7) { acc, c -> acc * 31 + c.code }.mod(360)).toFloat()

/** Miniature de la capture du site, ou une tuile colorée avec l'initiale quand il n'y en a pas */
@Composable
fun ProjectAvatar(project: Project, modifier: Modifier = Modifier, size: Dp = 48.dp, radius: Dp = 13.dp) {
    val shape = RoundedCornerShape(radius)
    val hue = hueOf(project.name)
    val context = LocalContext.current
    val app = context.applicationContext as App
    Box(
        modifier.size(size).clip(shape).background(Color.hsv(hue, 0.5f, 0.2f), shape).border(1.dp, Color.hsv(hue, 0.45f, 0.38f), shape),
        contentAlignment = Alignment.Center,
    ) {
        Text(project.name.take(1).uppercase(), style = T.heading.copy(fontSize = (size.value * 0.4f).sp), color = Color.hsv(hue, 0.4f, 0.96f))
        if (project.thumbnailUrl != null) {
            AsyncImage(
                model = ImageRequest.Builder(context).data(app.api.absolute(project.thumbnailUrl)).crossfade(true).build(),
                imageLoader = app.images,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                alignment = Alignment.TopCenter,
                modifier = Modifier.fillMaxSize(),
            )
        }
    }
}

// ---------- États vides et erreurs ----------

@Composable
fun EmptyState(icon: ImageVector, title: String, body: String, modifier: Modifier = Modifier, action: (@Composable () -> Unit)? = null) {
    Column(modifier.fillMaxWidth().padding(horizontal = 32.dp, vertical = 48.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        IconTile(icon, C.muted, size = 56.dp)
        Spacer(Modifier.height(16.dp))
        Text(title, style = T.heading, color = C.text, textAlign = TextAlign.Center)
        Spacer(Modifier.height(6.dp))
        Text(body, style = T.small, color = C.muted, textAlign = TextAlign.Center)
        if (action != null) { Spacer(Modifier.height(20.dp)); action() }
    }
}

@Composable
fun ErrorBanner(message: String, onRetry: () -> Unit, modifier: Modifier = Modifier) {
    val offline = message.startsWith("Can't reach")
    Panel(modifier.fillMaxWidth(), onClick = onRetry, borderColor = C.danger.copy(alpha = 0.3f), color = C.danger.copy(alpha = 0.06f)) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(if (offline) Icons.Rounded.WifiOff else Icons.Rounded.ErrorOutline, null, Modifier.size(20.dp), tint = C.danger)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(message, style = T.smallMedium, color = C.text)
                Text("Tap to retry", style = T.small, color = C.muted)
            }
        }
    }
}

// ---------- Toasts ----------

@Composable
fun ToastHost(toasts: kotlinx.coroutines.flow.Flow<Toast>, modifier: Modifier = Modifier) {
    var current by remember { mutableStateOf<Toast?>(null) }
    var shown by remember { mutableStateOf(false) }
    LaunchedEffect(toasts) {
        toasts.collect {
            current = it
            shown = true
            delay(3200)
            shown = false
        }
    }
    Box(modifier.fillMaxWidth().padding(horizontal = 16.dp), contentAlignment = Alignment.BottomCenter) {
        AnimatedVisibility(
            visible = shown,
            enter = fadeIn(tween(180)) + slideInVertically(spring(dampingRatio = 0.75f)) { it / 2 },
            exit = fadeOut(tween(160)) + slideOutVertically(tween(160)) { it / 2 },
        ) {
            val toast = current
            if (toast != null) {
                val color = when (toast.kind) { ToastKind.Success -> C.ok; ToastKind.Error -> C.danger; ToastKind.Info -> C.primary }
                Row(
                    Modifier.fillMaxWidth().clip(Shapes.tile).background(Color(0xFF141418), Shapes.tile).border(1.dp, color.copy(alpha = 0.4f), Shapes.tile).padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.size(8.dp).background(color, CircleShape))
                    Spacer(Modifier.width(12.dp))
                    Text(toast.message, style = T.smallMedium, color = C.text, maxLines = 3, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}
