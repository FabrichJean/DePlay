package site.fabrich.ondeplay.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import site.fabrich.ondeplay.ui.theme.C

/**
 * Histogramme sur 14 jours. On peut y faire glisser le doigt : la barre touchée se détache et un petit retour haptique
 * marque chaque changement de jour. `selected` et `onSelect` sont tenus par l'appelant, qui affiche la valeur du jour.
 */
@Composable
fun BarChart(
    values: List<Long>,
    selected: Int?,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val reveal = remember { Animatable(0f) }
    LaunchedEffect(values) {
        reveal.snapTo(0f)
        reveal.animateTo(1f, tween(750, easing = FastOutSlowInEasing))
    }
    val tick = rememberTick()
    val count = values.size.coerceAtLeast(1)

    Canvas(
        modifier.pointerInput(count) {
            awaitEachGesture {
                val down = awaitFirstDown(requireUnconsumed = false)
                fun indexAt(x: Float) = ((x / size.width) * count).toInt().coerceIn(0, count - 1)
                var last = indexAt(down.position.x)
                onSelect(last)
                tick()
                do {
                    val event = awaitPointerEvent()
                    val change = event.changes.firstOrNull() ?: break
                    // Le parent a pris le geste (défilement vertical de la page) : on s'arrête
                    if (change.isConsumed) break
                    val index = indexAt(change.position.x)
                    if (index != last) { last = index; onSelect(index); tick() }
                } while (event.changes.any { it.pressed })
            }
        },
    ) {
        val gap = 6.dp.toPx()
        val barWidth = (size.width - gap * (count - 1)) / count
        val max = (values.maxOrNull() ?: 0L).coerceAtLeast(1L).toFloat()
        val dash = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 6.dp.toPx()))

        for (i in 0..2) {
            val y = size.height * i / 3f
            drawLine(C.border, Offset(0f, y), Offset(size.width, y), strokeWidth = 1.dp.toPx(), pathEffect = dash)
        }

        values.forEachIndexed { i, value ->
            val full = (value / max) * (size.height - 4.dp.toPx())
            val height = (full * reveal.value).coerceAtLeast(3.dp.toPx())
            val x = i * (barWidth + gap)
            val top = size.height - height
            val isSelected = selected == i
            val dimmed = selected != null && !isSelected
            val isToday = i == count - 1
            val brush = when {
                value == 0L -> Brush.verticalGradient(listOf(C.borderStrong, C.borderStrong))
                isSelected || (selected == null && isToday) -> Brush.verticalGradient(listOf(C.cyan, C.primary), startY = top, endY = size.height)
                else -> Brush.verticalGradient(listOf(C.primary.copy(alpha = if (dimmed) 0.2f else 0.55f), C.primary.copy(alpha = if (dimmed) 0.08f else 0.22f)), startY = top, endY = size.height)
            }
            drawRoundRect(brush, Offset(x, top), Size(barWidth, height), CornerRadius(5.dp.toPx()))
        }
    }
}

/** 24 barres, une par heure, de la plus ancienne à la plus récente : vert = tout va bien, ambre/rouge = échecs de la sonde */
@Composable
fun UptimeStrip(hours: List<Double?>, modifier: Modifier = Modifier) {
    val reveal = remember { Animatable(0f) }
    LaunchedEffect(hours) { reveal.snapTo(0f); reveal.animateTo(1f, tween(600, easing = FastOutSlowInEasing)) }
    Canvas(modifier) {
        val n = 24
        val gap = 3.dp.toPx()
        val barWidth = (size.width - gap * (n - 1)) / n
        for (i in 0 until n) {
            val failure = hours.getOrNull(i)
            val color: Color = when {
                failure == null -> C.borderStrong
                failure == 0.0 -> C.ok
                failure < 0.5 -> C.warn
                else -> C.danger
            }
            val progress = ((reveal.value * (n + 6)) - i).coerceIn(0f, 1f)
            val h = size.height * (0.55f + 0.45f * progress)
            drawRoundRect(color.copy(alpha = if (failure == null) 1f else progress), Offset(i * (barWidth + gap), size.height - h), Size(barWidth, h), CornerRadius(barWidth / 2.2f))
        }
    }
}
