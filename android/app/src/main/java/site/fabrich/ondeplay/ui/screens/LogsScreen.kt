package site.fabrich.ondeplay.ui.screens

import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import site.fabrich.ondeplay.state.LogsViewModel
import site.fabrich.ondeplay.ui.components.EmptyState
import site.fabrich.ondeplay.ui.components.ErrorBanner
import site.fabrich.ondeplay.ui.components.Hairline
import site.fabrich.ondeplay.ui.components.RoundIconButton
import site.fabrich.ondeplay.ui.components.Segmented
import site.fabrich.ondeplay.ui.components.Skeleton
import site.fabrich.ondeplay.ui.components.StatusPill
import site.fabrich.ondeplay.ui.components.pressable
import site.fabrich.ondeplay.ui.relative
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.T

private val Terminal = Color(0xFF070709)

@Composable
fun LogsScreen(vm: LogsViewModel, onBack: () -> Unit) {
    val res by vm.logs.state.collectAsStateWithLifecycle()
    val data = res.data
    val clipboard = LocalClipboardManager.current
    var tab by remember { mutableStateOf(0) }

    // Un build en cours se suit de près (2 s) ; sinon on revérifie rarement
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(vm) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                vm.logs.refresh(silent = true)
                delay(if (vm.logs.state.value.data?.build?.status == "building") 2_000 else 15_000)
            }
        }
    }

    val hasRuntime = data?.runtime != null
    val showRuntime = hasRuntime && tab == 1
    val lines: List<Pair<String, String?>> = if (showRuntime) {
        data?.runtime?.lines.orEmpty().map { it to null }
    } else {
        data?.build?.lines.orEmpty().map { it.message to it.tone }
    }
    val times: List<String> = if (showRuntime) emptyList() else data?.build?.lines.orEmpty().map { it.time }

    val listState = rememberLazyListState()
    var follow by remember { mutableStateOf(true) }
    val atEnd by remember {
        derivedStateOf {
            val info = listState.layoutInfo
            val last = info.visibleItemsInfo.lastOrNull()
            last == null || last.index >= info.totalItemsCount - 1
        }
    }
    LaunchedEffect(lines.size, tab) { if (follow && lines.isNotEmpty()) listState.scrollToItem(lines.lastIndex) }
    LaunchedEffect(listState) { snapshotFlow { listState.isScrollInProgress }.collect { moving -> if (!moving) follow = atEnd } }

    Column(Modifier.fillMaxSize().background(C.bg).statusBarsPadding()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            RoundIconButton(Icons.AutoMirrored.Rounded.ArrowBack, "Back", onBack)
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                Text(data?.project?.name ?: "Logs", style = T.heading, color = C.text, maxLines = 1)
                val build = data?.build
                Text(
                    if (showRuntime) "Container · ${data?.runtime?.state.orEmpty()}" else if (build != null) "Build · ${relative(build.createdAt)}" else "No build yet",
                    style = T.small, color = C.muted, maxLines = 1,
                )
            }
            if (!showRuntime) data?.build?.status?.takeIf { it.isNotBlank() }?.let { StatusPill(it) }
            Spacer(Modifier.width(8.dp))
            RoundIconButton(Icons.Rounded.ContentCopy, "Copy logs", {
                clipboard.setText(AnnotatedString(lines.joinToString("\n") { it.first }))
            })
        }

        if (hasRuntime) {
            Segmented(listOf("Build", "Runtime"), tab, { tab = it; follow = true }, Modifier.padding(horizontal = 16.dp).padding(bottom = 10.dp))
        }

        Box(
            Modifier.weight(1f).fillMaxWidth().padding(horizontal = 12.dp).padding(bottom = 12.dp)
                .clip(RoundedCornerShape(16.dp)).background(Terminal, RoundedCornerShape(16.dp)).border(1.dp, C.border, RoundedCornerShape(16.dp)),
        ) {
            when {
                data == null && res.error != null -> Box(Modifier.padding(14.dp)) { ErrorBanner(res.error ?: "", { vm.logs.refresh() }) }
                data == null -> Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    repeat(8) { Skeleton(Modifier.fillMaxWidth(if (it % 3 == 0) 0.9f else 0.6f).height(14.dp)) }
                }
                lines.isEmpty() -> EmptyState(
                    Icons.Rounded.Terminal,
                    if (showRuntime) (if (data.runtime?.available == true) "No output yet" else "Container unavailable") else "No build logs yet",
                    if (showRuntime) "The container has not printed anything recently." else "Logs appear here as soon as a build starts.",
                    Modifier.align(Alignment.Center),
                )
                else -> LazyColumn(
                    state = listState, modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 14.dp),
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    items(lines.size) { i ->
                        val (message, tone) = lines[i]
                        Row {
                            if (times.isNotEmpty()) {
                                Text(times.getOrElse(i) { "" }, style = T.monoSmall.copy(fontSize = 11.sp), color = C.subtle, modifier = Modifier.width(58.dp))
                            }
                            Text(message, style = T.monoSmall, color = toneColor(message, tone), modifier = Modifier.weight(1f))
                        }
                    }
                }
            }
            androidx.compose.animation.AnimatedVisibility(
                visible = !follow && lines.isNotEmpty(),
                enter = fadeIn() + scaleIn(), exit = fadeOut() + scaleOut(),
                modifier = Modifier.align(Alignment.BottomEnd).padding(14.dp),
            ) {
                Box(
                    Modifier.size(44.dp).clip(RoundedCornerShape(50)).background(C.surfaceHi, RoundedCornerShape(50)).border(1.dp, C.borderStrong, RoundedCornerShape(50))
                        .pressable(haptic = true) { follow = true },
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.Rounded.KeyboardArrowDown, "Jump to latest", tint = C.text) }
            }
        }
        Spacer(Modifier.navigationBarsPadding())
    }
}

private fun toneColor(message: String, tone: String?): Color {
    val lower = message.lowercase()
    return when {
        tone == "success" -> C.ok
        tone == "muted" -> C.subtle
        "error" in lower || "failed" in lower || "fatal" in lower -> C.danger
        "warn" in lower -> C.warn
        else -> Color(0xFFD7D7DC)
    }
}
