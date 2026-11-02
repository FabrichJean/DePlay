package site.fabrich.ondeplay.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.RocketLaunch
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material.icons.rounded.Undo
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import coil.compose.AsyncImage
import coil.request.ImageRequest
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import site.fabrich.ondeplay.App
import site.fabrich.ondeplay.ToastKind
import site.fabrich.ondeplay.data.HistoryItem
import site.fabrich.ondeplay.data.Project
import site.fabrich.ondeplay.state.ProjectViewModel
import site.fabrich.ondeplay.ui.bytes
import site.fabrich.ondeplay.ui.components.ErrorBanner
import site.fabrich.ondeplay.ui.components.Hairline
import site.fabrich.ondeplay.ui.components.Panel
import site.fabrich.ondeplay.ui.components.PrimaryButton
import site.fabrich.ondeplay.ui.components.ProjectAvatar
import site.fabrich.ondeplay.ui.components.PulseDot
import site.fabrich.ondeplay.ui.components.RoundIconButton
import site.fabrich.ondeplay.ui.components.SecondaryButton
import site.fabrich.ondeplay.ui.components.SectionHeader
import site.fabrich.ondeplay.ui.components.Skeleton
import site.fabrich.ondeplay.ui.components.Sparkline
import site.fabrich.ondeplay.ui.components.StatusPill
import site.fabrich.ondeplay.ui.components.pressable
import site.fabrich.ondeplay.ui.components.statusStyle
import site.fabrich.ondeplay.ui.host
import site.fabrich.ondeplay.ui.relative
import site.fabrich.ondeplay.ui.screens.manage.EnvEditor
import site.fabrich.ondeplay.ui.screens.manage.EnvVar
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.Shapes
import site.fabrich.ondeplay.ui.theme.T

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProjectScreen(vm: ProjectViewModel, onBack: () -> Unit, onLogs: () -> Unit, onManage: (String) -> Unit = {}, onDeleted: () -> Unit = {}) {
    val projectRes by vm.project.state.collectAsStateWithLifecycle()
    val historyRes by vm.history.state.collectAsStateWithLifecycle()
    val envRes by vm.env.state.collectAsStateWithLifecycle()
    val redeploying by vm.redeploying.collectAsStateWithLifecycle()
    val project = projectRes.data
    val uri = LocalUriHandler.current
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var confirm by remember { mutableStateOf(false) }
    var restore by remember { mutableStateOf<HistoryItem?>(null) }
    val restorer = site.fabrich.ondeplay.ui.components.rememberDoer()
    val restoreApi = site.fabrich.ondeplay.ui.components.rememberApi()
    var envSheet by remember { mutableStateOf(false) }
    var envDraft by remember(project?.id) { mutableStateOf<List<EnvVar>>(emptyList()) }
    var envBusy by remember { mutableStateOf(false) }
    var envMessage by remember { mutableStateOf<String?>(null) }

    // Rafraîchit tant que l'écran est visible : toutes les 4 s pendant un build, toutes les 30 s sinon
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(vm) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                vm.refresh(silent = true)
                delay(if (vm.project.state.value.data?.status == "building") 4_000 else 30_000)
            }
        }
    }

    LaunchedEffect(project?.id) {
        if (project != null) vm.env.refresh()
    }
    LaunchedEffect(envRes.data) {
        if (envRes.data != null) envDraft = envRes.data!!
    }

    val statusTop = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
    val navBottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    val state = rememberLazyListState()

    Box(Modifier.fillMaxSize().background(C.bg)) {
        LazyColumn(
            state = state, modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(bottom = navBottom + 32.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (project == null) {
                item { Spacer(Modifier.height(statusTop + 64.dp)) }
                item {
                    Column(Modifier.padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        if (projectRes.error != null) ErrorBanner(projectRes.error ?: "", { vm.refresh() })
                        else {
                            Skeleton(Modifier.size(64.dp), RoundedCornerShape(16.dp))
                            Skeleton(Modifier.fillMaxWidth(0.6f).height(30.dp))
                            Skeleton(Modifier.fillMaxWidth().height(120.dp), Shapes.card)
                        }
                    }
                }
            } else {
                item(key = "hero") { Hero(project, statusTop) }
                item(key = "title") { TitleBlock(project, onCopy = {
                    clipboard.setText(AnnotatedString(project.url))
                    (context.applicationContext as App).toasts.tryEmit(site.fabrich.ondeplay.Toast("Address copied", ToastKind.Success))
                }, onOpen = { uri.openUri(project.url) }) }

                val deployable = (project.type == "website" || project.type == "webservice") && project.status != "suspended"
                item(key = "actions") {
                    Row(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (deployable) {
                            PrimaryButton(
                                if (project.status == "building") "Building…" else "Redeploy", { confirm = true },
                                Modifier.weight(1.1f), icon = Icons.Rounded.RocketLaunch,
                                loading = redeploying, enabled = project.status != "building",
                            )
                        }
                        if (project.type == "website" || project.type == "webservice") {
                            SecondaryButton("Env", { envSheet = true }, Modifier.weight(1f), icon = Icons.Rounded.Terminal)
                        }
                        SecondaryButton("Logs", onLogs, Modifier.weight(if (deployable) 1f else 1.4f), icon = Icons.Rounded.Terminal)
                    }
                }

                if (project.status == "suspended") {
                    item(key = "suspended") {
                        Panel(Modifier.padding(horizontal = 16.dp).fillMaxWidth(), borderColor = C.danger.copy(alpha = 0.3f), color = C.danger.copy(alpha = 0.07f)) {
                            Column(Modifier.padding(14.dp)) {
                                Text("Suspended by Deplay", style = T.bodySemi, color = C.text)
                                Text(project.suspendedReason.ifBlank { "Contact the administrators for details." }, style = T.small, color = C.muted)
                            }
                        }
                    }
                }

                if (project.type == "website" || project.type == "webservice") {
                    item(key = "stats") { Stats(project) }
                }
                item(key = "details") { Details(project) }
                item(key = "manage") { site.fabrich.ondeplay.ui.screens.manage.ManageSection(project, onManage, onDeleted) }

                val history = historyRes.data?.deployments.orEmpty()
                if (project.type == "website" || project.type == "webservice") {
                    item(key = "history-h") { SectionHeader("Deployments", Modifier.padding(horizontal = 16.dp)) }
                    when {
                        historyRes.data == null && historyRes.error != null -> item(key = "history-e") { ErrorBanner(historyRes.error ?: "", { vm.history.refresh() }, Modifier.padding(horizontal = 16.dp)) }
                        historyRes.data == null -> item(key = "history-s") { Skeleton(Modifier.padding(horizontal = 16.dp).fillMaxWidth().height(160.dp), Shapes.card) }
                        history.isEmpty() -> item(key = "history-0") {
                            Text("No deployment yet. Tap Redeploy to build this project.", style = T.small, color = C.muted, modifier = Modifier.padding(horizontal = 20.dp))
                        }
                        else -> item(key = "history") {
                            Panel(Modifier.padding(horizontal = 16.dp).fillMaxWidth()) {
                                Column {
                                    history.take(12).forEachIndexed { i, d ->
                                        HistoryRow(d, first = i == 0, last = i == minOf(history.size, 12) - 1, onRestore = if (d.canRollback && !d.current) ({ restore = d }) else null)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Une fois l'image sortie de l'écran, une barre pleine prend le relais : le titre ne passe plus sous les boutons
        val showBar by remember { derivedStateOf { state.firstVisibleItemIndex >= 1 } }
        androidx.compose.animation.AnimatedVisibility(showBar, enter = androidx.compose.animation.fadeIn(), exit = androidx.compose.animation.fadeOut()) {
            Box(Modifier.fillMaxWidth().background(C.bg).padding(top = statusTop).height(56.dp + statusTop)) {
                Text(
                    project?.name.orEmpty(), style = T.bodySemi, color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.align(Alignment.Center).padding(horizontal = 64.dp),
                )
                Hairline(Modifier.align(Alignment.BottomCenter))
            }
        }

        // Boutons flottants au-dessus de l'image
        Row(Modifier.fillMaxWidth().padding(top = statusTop + 8.dp, start = 12.dp, end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            RoundIconButton(Icons.AutoMirrored.Rounded.ArrowBack, "Back", onBack)
            Spacer(Modifier.weight(1f))
            if (project != null && project.url.isNotBlank()) RoundIconButton(Icons.Rounded.OpenInNew, "Open site", { uri.openUri(project.url) })
        }
    }

    restore?.let { target ->
        site.fabrich.ondeplay.ui.components.ActionSheet(
            "Restore this version?",
            "Deplay republishes the ${if (target.commit.isNotBlank()) "commit ${target.commit.take(7)}" else "version"} built ${relative(target.createdAt)} without rebuilding it.",
            "Restore", { restore = null }, {
                restore = null
                restorer.run(success = "Restoring…", onDone = { ok -> if (ok) { vm.refresh(silent = true); onLogs() } }) {
                    restoreApi.call("POST", "/api/projects/${vm.id}/rollback", site.fabrich.ondeplay.data.obj("deploymentId" to target.id))
                }
            }, icon = Icons.Rounded.Undo,
        )
    }

    if (confirm && project != null) {
        val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { confirm = false },
            sheetState = sheet,
            containerColor = C.surface,
            contentColor = C.text,
            shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
        ) {
            Column(Modifier.padding(horizontal = 20.dp).padding(bottom = 24.dp).navigationBarsPadding()) {
                Text("Redeploy ${project.name}?", style = T.title.copy(fontSize = 22.sp), color = C.text)
                Spacer(Modifier.height(8.dp))
                Text(
                    "Deplay rebuilds ${if (project.source == "upload") "the uploaded files" else "branch ${project.branch.ifBlank { "main" }}"}. " +
                        "The live version keeps running and is replaced only when the build succeeds.",
                    style = T.body, color = C.muted,
                )
                Spacer(Modifier.height(22.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    SecondaryButton("Cancel", { scope.launch { sheet.hide(); confirm = false } }, Modifier.weight(1f))
                    PrimaryButton("Redeploy", {
                        scope.launch { sheet.hide() }
                        confirm = false
                        vm.redeploy { ok -> if (ok) onLogs() }
                    }, Modifier.weight(1.4f), icon = Icons.Rounded.RocketLaunch)
                }
            }
        }
    }

    if (envSheet && project != null) {
        val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { envSheet = false },
            sheetState = sheet,
            containerColor = C.surface,
            contentColor = C.text,
            shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
        ) {
            Column(Modifier.padding(horizontal = 20.dp).padding(bottom = 24.dp).navigationBarsPadding()) {
                Text("Environment variables", style = T.title.copy(fontSize = 22.sp), color = C.text)
                Spacer(Modifier.height(8.dp))
                Text("Changes apply to the next deployment. Secrets stay on the server and are injected into the build/runtime.", style = T.body, color = C.muted)
                Spacer(Modifier.height(12.dp))
                if (envRes.error != null) {
                    ErrorBanner(envRes.error ?: "", onRetry = { vm.env.refresh() })
                }
                if (envMessage != null) {
                    Text(envMessage ?: "", style = T.small, color = C.ok, modifier = Modifier.padding(bottom = 8.dp))
                }
                EnvEditor(envDraft, {
                    envDraft = it
                    envMessage = null
                }, Modifier.fillMaxWidth())
                Spacer(Modifier.height(18.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    SecondaryButton("Close", { envSheet = false }, Modifier.weight(1f))
                    PrimaryButton(
                        if (envBusy) "Saving…" else "Save",
                        {
                            envBusy = true
                            envMessage = null
                            vm.saveEnv(envDraft) { ok, error ->
                                envBusy = false
                                if (ok) {
                                    envMessage = "Saved. The next deployment will use these values."
                                } else {
                                    envMessage = error ?: "Could not save the environment variables."
                                }
                            }
                        },
                        Modifier.weight(1.4f),
                        loading = envBusy,
                    )
                }
            }
        }
    }
}

@Composable
private fun Hero(project: Project, statusTop: androidx.compose.ui.unit.Dp) {
    val context = LocalContext.current
    val app = context.applicationContext as App
    Box(Modifier.fillMaxWidth().height((if (project.thumbnailUrl != null) 210.dp else 118.dp) + statusTop)) {
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(C.primary.copy(alpha = 0.22f), C.cyan.copy(alpha = 0.06f), C.bg))))
        if (project.thumbnailUrl != null) {
            AsyncImage(
                model = ImageRequest.Builder(context).data(app.api.absolute(project.thumbnailUrl)).crossfade(true).build(),
                imageLoader = app.images, contentDescription = null, contentScale = ContentScale.Crop, alignment = Alignment.TopCenter,
                modifier = Modifier.fillMaxSize().alpha(0.9f),
            )
        } else {
            Text(
                project.name.take(1).uppercase(), style = T.display.copy(fontSize = 120.sp), color = Color.White.copy(alpha = 0.05f),
                modifier = Modifier.align(Alignment.Center),
            )
        }
        // Fondu vers le fond de l'écran, pour que le titre se pose dessus
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.45f to Color.Transparent, 1f to C.bg)))
        Box(Modifier.fillMaxWidth().height(statusTop + 70.dp).background(Brush.verticalGradient(listOf(Color(0x99000000), Color.Transparent))))
    }
}

@Composable
private fun TitleBlock(project: Project, onCopy: () -> Unit, onOpen: () -> Unit) {
    Column(Modifier.padding(horizontal = 16.dp).padding(top = 0.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(project.name, style = T.title, color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
        }
        Spacer(Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            StatusPill(project.status)
            Tag(typeLabel(project.type))
            if (project.branch.isNotBlank()) Tag(project.branch, mono = true)
        }
        if (project.description.isNotBlank()) {
            Text(project.description, style = T.body, color = C.muted, modifier = Modifier.padding(top = 12.dp), maxLines = 4, overflow = TextOverflow.Ellipsis)
        }
        if (project.url.isNotBlank()) {
            Spacer(Modifier.height(16.dp))
            Panel(Modifier.fillMaxWidth(), onClick = onOpen, onLongClick = onCopy) {
                Row(Modifier.padding(start = 16.dp, end = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(host(project.url), style = T.monoMedium, color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f).padding(vertical = 14.dp))
                    Box(Modifier.size(44.dp).clip(CircleShape).pressable(onClick = onCopy), contentAlignment = Alignment.Center) {
                        Icon(Icons.Rounded.ContentCopy, "Copy address", Modifier.size(18.dp), tint = C.muted)
                    }
                }
            }
        }
    }
}

@Composable
private fun Tag(text: String, mono: Boolean = false) {
    Text(
        text, style = if (mono) T.monoSmall else T.label, color = C.muted, maxLines = 1, overflow = TextOverflow.Ellipsis,
        modifier = Modifier.clip(Shapes.pill).background(C.surfaceHi).border(1.dp, C.border, Shapes.pill).padding(horizontal = 10.dp, vertical = 4.dp),
    )
}

@Composable
private fun Stats(project: Project) {
    Column(Modifier.padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Panel(Modifier.weight(1f).fillMaxHeight()) {
                Column(Modifier.padding(start = 16.dp, top = 14.dp, end = 16.dp)) {
                    Text("VISITS", style = T.caption, color = C.subtle)
                    Text(project.stats.visits, style = T.metric, color = C.text, modifier = Modifier.padding(top = 4.dp))
                    Sparkline(project.sparkline, C.primary, Modifier.fillMaxWidth().height(40.dp).padding(top = 6.dp))
                }
            }
            Column(Modifier.weight(1f).fillMaxHeight(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                MiniStat("REQUESTS", project.stats.requests, Modifier.weight(1f))
                MiniStat("ERRORS", project.stats.errors, Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun MiniStat(label: String, value: String, modifier: Modifier) {
    Panel(modifier.fillMaxWidth()) {
        Column(Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
            Text(label, style = T.caption, color = C.subtle)
            Text(value, style = T.monoMedium.copy(fontSize = 18.sp), color = C.text, modifier = Modifier.padding(top = 2.dp))
        }
    }
}

@Composable
private fun Details(project: Project) {
    val rows = buildList {
        add("Type" to typeLabel(project.type))
        add("Source" to if (project.source == "upload") "Uploaded files" else "GitHub")
        if (project.branch.isNotBlank()) add("Branch" to project.branch)
        if (project.fileCount > 0) add("Files" to "${project.fileCount}")
        if (project.sizeBytes > 0) add("Size" to bytes(project.sizeBytes))
        add("Deployments" to project.stats.deployments.toString())
        if (project.updatedLabel.isNotBlank()) add("Last activity" to project.updatedLabel)
    }
    Panel(Modifier.padding(horizontal = 16.dp).fillMaxWidth()) {
        Column {
            rows.forEachIndexed { i, (k, v) ->
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(k, style = T.small, color = C.muted, modifier = Modifier.weight(1f))
                    Text(v, style = T.monoSmall.copy(fontSize = 13.sp), color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                if (i < rows.lastIndex) Hairline(Modifier.padding(horizontal = 16.dp))
            }
        }
    }
}

@Composable
private fun HistoryRow(d: HistoryItem, first: Boolean, last: Boolean, onRestore: (() -> Unit)? = null) {
    val style = statusStyle(d.status)
    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).then(if (onRestore != null) Modifier.clickable(onClick = onRestore) else Modifier).padding(horizontal = 16.dp)) {
        // Rail : un fil continu d'une ligne à l'autre, avec le point d'état à hauteur de la première ligne de texte
        Column(Modifier.width(20.dp).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.width(1.dp).height(13.dp).background(if (first) Color.Transparent else C.border))
            PulseDot(style.color, style.pulsing, size = 8.dp, modifier = Modifier.size(20.dp))
            Box(Modifier.weight(1f).width(1.dp).background(if (last) Color.Transparent else C.border))
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f).padding(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(if (d.commit.isNotBlank()) d.commit.take(7) else style.label, style = T.monoMedium, color = C.text)
                if (d.current) {
                    Text("LIVE", style = T.caption.copy(fontSize = 10.sp), color = C.ok, modifier = Modifier.clip(Shapes.pill).background(C.ok.copy(alpha = 0.12f)).padding(horizontal = 7.dp, vertical = 2.dp))
                }
            }
            Text(
                listOfNotNull(
                    d.branch.takeIf { it.isNotBlank() },
                    when (d.trigger) { "webhook" -> "push"; "rollback" -> "rollback"; else -> "manual" },
                    d.duration.takeIf { it.isNotBlank() && d.status != "building" },
                ).joinToString(" · "),
                style = T.monoSmall, color = C.muted, maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
        }
        Text(relative(d.createdAt), style = T.small, color = C.subtle, modifier = Modifier.padding(top = 12.dp))
    }
}
