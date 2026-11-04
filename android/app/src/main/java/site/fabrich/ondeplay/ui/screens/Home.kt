package site.fabrich.ondeplay.ui.screens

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
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Dns
import androidx.compose.material.icons.rounded.Campaign
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material.icons.rounded.RocketLaunch
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import site.fabrich.ondeplay.ui.Text
import site.fabrich.ondeplay.ui.components.pressable
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.delay
import site.fabrich.ondeplay.data.Health
import site.fabrich.ondeplay.data.Overview
import site.fabrich.ondeplay.data.Platform
import site.fabrich.ondeplay.state.AppViewModel
import site.fabrich.ondeplay.ui.components.BarChart
import site.fabrich.ondeplay.ui.components.EmptyState
import site.fabrich.ondeplay.ui.components.ErrorBanner
import site.fabrich.ondeplay.ui.components.IconTile
import site.fabrich.ondeplay.ui.components.Panel
import site.fabrich.ondeplay.ui.components.PulseDot
import site.fabrich.ondeplay.ui.components.ScreenList
import site.fabrich.ondeplay.ui.components.SectionHeader
import site.fabrich.ondeplay.ui.components.Segmented
import site.fabrich.ondeplay.ui.components.Skeleton
import site.fabrich.ondeplay.ui.components.Sparkline
import site.fabrich.ondeplay.ui.components.UptimeStrip
import site.fabrich.ondeplay.ui.compact
import site.fabrich.ondeplay.ui.dayLabel
import site.fabrich.ondeplay.ui.greeting
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.T
import java.time.LocalTime
import java.util.Locale

private data class Attention(val icon: ImageVector, val color: Color, val title: String, val detail: String, val projectId: String)

@Composable
fun HomeScreen(vm: AppViewModel, onOpenProject: (String) -> Unit, onSeeProjects: () -> Unit, onSeeDeploys: () -> Unit) {
    val overview by vm.overview.state.collectAsStateWithLifecycle()
    val deployments by vm.deployments.state.collectAsStateWithLifecycle()
    val projects by vm.projects.state.collectAsStateWithLifecycle()
    val platform by vm.platform.state.collectAsStateWithLifecycle()
    val pendingAnnouncement by vm.pendingAnnouncement.state.collectAsStateWithLifecycle()
    val update by vm.update.collectAsStateWithLifecycle()
    val updateProgress by vm.updateProgress.collectAsStateWithLifecycle()
    val context = LocalContext.current

    LaunchedEffect(Unit) { vm.checkForUpdate() }

    val count = projects.data?.projects?.size
    ScreenList(
        title = greeting(LocalTime.now().hour),
        subtitle = count?.let { if (it == 0) "No projects yet" else "$it ${if (it == 1) "project" else "projects"} on Deplay" },
        refreshing = overview.refreshing,
        onRefresh = { vm.refreshAll(silent = false) },
    ) {
        update?.let {
            val progress = updateProgress
            item(key = "app-update") {
                Notice(
                    Icons.Rounded.RocketLaunch,
                    C.primary,
                    if (progress != null) "Updating Deplay" else "Update available",
                    if (progress != null) "Downloading Deplay ${it.latestVersion}…" else "Deplay ${it.latestVersion} is ready. Your session stays active, and the update keeps the same app package.",
                    actionLabel = if (progress != null) "${progress.percent}%" else "Update now",
                    onAction = { if (progress == null) vm.installUpdate(context) },
                    extraContent = if (progress != null) {
                        @Composable {
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                LinearProgressIndicator(
                                    progress = { (progress.percent.coerceIn(0, 100) / 100f) },
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                Text(
                                    text = "${progress.percent}% • ${progress.downloadedBytes / 1024 / 1024} MB / ${if (progress.totalBytes > 0) (progress.totalBytes / 1024 / 1024) else 0} MB",
                                    style = T.small,
                                    color = C.muted,
                                )
                            }
                        }
                    } else {
                        // Secours : si l'installation intégrée échoue, le navigateur télécharge l'APK et on l'installe depuis ses téléchargements
                        @Composable {
                            Text(
                                text = "Problem installing? Download manually",
                                style = T.smallMedium, color = C.primary,
                                modifier = Modifier.pressable { openManualDownload(context) }.padding(vertical = 4.dp),
                            )
                        }
                    },
                )
            }
        }
        pendingAnnouncement.data?.announcement?.let { announcement ->
            if (announcement.title.isNotBlank() || announcement.body.isNotBlank()) {
                item(key = "public-announcement-${announcement.id}") {
                    Notice(Icons.Rounded.Campaign, C.primary, announcement.title.ifBlank { "Announcement" }, announcement.body)
                }
            }
        }
        platform.data?.let { platformNotice(it) }

        val o = overview.data
        when {
            o == null && overview.error != null -> item(key = "error") { ErrorBanner(overview.error ?: "", onRetry = { vm.overview.refresh() }) }
            o == null -> item(key = "skeleton") { HomeSkeleton() }
            projects.data?.projects?.isEmpty() == true -> item(key = "empty") {
                EmptyState(Icons.Rounded.RocketLaunch, "Nothing deployed yet", "Create your first project from the Deplay dashboard on the web, then watch it here.")
            }
            else -> {
                item(key = "health") { HealthCard(o.health) }
                item(key = "kpis") { KpiGrid(o) }
                item(key = "traffic") { TrafficCard(o) }

                val attention = attentionItems(o)
                if (attention.isNotEmpty()) {
                    item(key = "attention-h") { SectionHeader("Needs attention") }
                    attention.forEachIndexed { index, a ->
                        item(key = "attention-$index") { AttentionRow(a) { onOpenProject(a.projectId) } }
                    }
                }

                val recent = deployments.data?.deployments?.take(4).orEmpty()
                if (recent.isNotEmpty()) {
                    item(key = "recent-h") { SectionHeader("Recent deployments", action = "See all", onAction = onSeeDeploys) }
                    recent.forEach { d ->
                        item(key = "recent-${d.id}") { DeploymentRow(d, onClick = { d.projectId?.let(onOpenProject) }) }
                    }
                }

                if (o.traffic.top.isNotEmpty()) {
                    item(key = "top-h") { SectionHeader("Top sites · 14 days", action = "All projects", onAction = onSeeProjects) }
                    item(key = "top") { TopSites(o, onOpenProject) }
                }
            }
        }
    }
}

private fun LazyListScope.platformNotice(platform: Platform) {
    val suspended = platform.suspended
    val announcement = platform.announcement
    val paused = platform.paused
    if (suspended != null) {
        item(key = "suspended") { Notice(Icons.Rounded.Lock, C.danger, "Account suspended", suspended.reason.ifBlank { "Contact the Deplay administrators." }) }
    } else if (paused.builds) {
        item(key = "paused") { Notice(Icons.Rounded.WarningAmber, C.warn, "Builds are paused", paused.message.ifBlank { "New deployments will wait until builds resume." }) }
    }
    if (announcement != null && announcement.text.isNotBlank()) {
        val color = when (announcement.level) { "critical", "error" -> C.danger; "warning", "warn" -> C.warn; else -> C.primary }
        item(key = "announcement") { Notice(Icons.Rounded.Campaign, color, null, announcement.text) }
    }
}

@Composable
private fun Notice(
    icon: ImageVector,
    color: Color,
    title: String?,
    text: String,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
    extraContent: (@Composable () -> Unit)? = null,
) {
    Panel(Modifier.fillMaxWidth(), borderColor = color.copy(alpha = 0.3f), color = color.copy(alpha = 0.07f)) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.Top) {
            Icon(icon, null, Modifier.size(20.dp), tint = color)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (title != null) Text(title, style = T.bodySemi, color = C.text)
                Text(text, style = T.small, color = if (title != null) C.muted else C.text)
                extraContent?.invoke()
            }
            if (actionLabel != null && onAction != null) {
                Spacer(Modifier.width(8.dp))
                TextButton(onClick = onAction) { Text(actionLabel, style = T.bodySemi, color = color) }
            }
        }
    }
}

// ---------- Santé ----------

@Composable
private fun HealthCard(health: Health) {
    val down = health.items.filter { it.state == "down" }
    val (color, title, detail) = when {
        health.monitored == 0 -> Triple(C.muted, "No sites monitored yet", "Live websites and services are checked every few minutes.")
        down.isNotEmpty() -> Triple(
            C.danger,
            if (down.size == 1) "${down[0].name} is down" else "${down.size} sites are down",
            if (down.size == 1) down[0].lastError.ifBlank { "Not answering our checks." } else down.joinToString(", ") { it.name },
        )
        health.unknown == health.monitored -> Triple(C.primary, "Running first checks", "Results appear within a few minutes.")
        else -> Triple(C.ok, "All systems operational", "Every monitored site answered its last check.")
    }
    // Une barre par heure pour l'ensemble des sites : la pire part d'échecs de l'heure
    val hours = remember(health) {
        List(24) { i -> health.items.mapNotNull { it.bars.getOrNull(i) }.maxOrNull() }
    }

    Panel(Modifier.fillMaxWidth(), borderColor = color.copy(alpha = 0.22f)) {
        Column(Modifier.padding(18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                PulseDot(color, pulsing = health.monitored > 0, size = 9.dp)
                Spacer(Modifier.width(6.dp))
                Text(title, style = T.heading, color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Text(detail, style = T.small, color = C.muted, modifier = Modifier.padding(top = 2.dp, start = 29.dp), maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (health.monitored > 0) {
                Spacer(Modifier.height(16.dp))
                UptimeStrip(hours, Modifier.fillMaxWidth().height(30.dp))
                Row(Modifier.fillMaxWidth().padding(top = 6.dp)) {
                    Text("24h ago", style = T.caption, color = C.subtle, modifier = Modifier.weight(1f))
                    Text("now", style = T.caption, color = C.subtle)
                }
                Spacer(Modifier.height(14.dp))
                Row(Modifier.fillMaxWidth()) {
                    Metric("UPTIME", health.uptimePercent?.let { String.format(Locale.US, "%.2f%%", it) } ?: "—", Modifier.weight(1f))
                    Metric("LATENCY", health.avgLatencyMs?.let { "$it ms" } ?: "—", Modifier.weight(1f))
                    Metric("SITES UP", "${health.up}/${health.monitored}", Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun Metric(label: String, value: String, modifier: Modifier = Modifier) {
    Column(modifier) {
        Text(label, style = T.caption, color = C.subtle)
        Text(value, style = T.monoMedium.copy(fontSize = 15.sp), color = C.text, modifier = Modifier.padding(top = 2.dp))
    }
}

// ---------- Chiffres clés ----------

@Composable
private fun KpiGrid(o: Overview) {
    val visits = o.days.map { it.visits.toDouble() }
    val requests = o.days.map { it.requests.toDouble() }
    val builds = o.days.map { (it.deployed + it.failed).toDouble() }
    val errors = o.days.map { it.errors.toDouble() }
    val errorRate = if (o.traffic.requests > 0) o.traffic.errors * 100.0 / o.traffic.requests else 0.0
    val total = o.deployments.deployed + o.deployments.failed

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Kpi("VISITS", compact(o.traffic.visits), "14 days", C.muted, visits, C.primary, Modifier.weight(1f).fillMaxHeight())
            Kpi("REQUESTS", compact(o.traffic.requests), "14 days", C.muted, requests, C.cyan, Modifier.weight(1f).fillMaxHeight())
        }
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Kpi(
                "BUILDS", total.toString(),
                o.deployments.successPercent?.let { "${it.toInt()}% succeeded" } ?: "no builds",
                if ((o.deployments.successPercent ?: 100.0) < 80) C.warn else C.ok, builds, C.ok, Modifier.weight(1f).fillMaxHeight(),
            )
            Kpi(
                "ERRORS", compact(o.traffic.errors),
                if (o.traffic.requests > 0) String.format(Locale.US, "%.1f%% of requests", errorRate) else "no traffic",
                if (errorRate >= 1.0) C.warn else C.muted, errors, if (errorRate >= 1.0) C.warn else C.subtle, Modifier.weight(1f).fillMaxHeight(),
            )
        }
    }
}

@Composable
private fun Kpi(label: String, value: String, note: String, noteColor: Color, spark: List<Double>, sparkColor: Color, modifier: Modifier) {
    Panel(modifier) {
        Column(Modifier.padding(start = 16.dp, top = 14.dp, end = 16.dp, bottom = 0.dp)) {
            Text(label, style = T.caption, color = C.subtle)
            Text(value, style = T.metric, color = C.text, modifier = Modifier.padding(top = 4.dp))
            Text(note, style = T.small, color = noteColor, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Sparkline(spark, sparkColor, Modifier.fillMaxWidth().height(40.dp).padding(top = 6.dp))
        }
    }
}

// ---------- Trafic ----------

@Composable
private fun TrafficCard(o: Overview) {
    var metric by remember { mutableStateOf(0) }
    var selected by remember { mutableStateOf<Int?>(null) }
    val values = remember(o, metric) { o.days.map { if (metric == 0) it.visits else it.requests } }

    // La sélection s'efface seule quelques secondes après le dernier geste
    LaunchedEffect(selected) {
        if (selected != null) { delay(3500); selected = null }
    }

    val day = selected?.let { o.days.getOrNull(it) }
    Panel(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                Column(Modifier.weight(1f)) {
                    Text(if (day != null) dayLabel(day.day).uppercase() else "LAST 14 DAYS", style = T.caption, color = if (day != null) C.cyan else C.subtle)
                    Text(
                        compact(if (day != null) values[selected!!] else values.sum()),
                        style = T.metricLarge, color = C.text, modifier = Modifier.padding(top = 4.dp),
                    )
                    Text(if (metric == 0) "visits" else "requests", style = T.small, color = C.muted)
                }
                Segmented(listOf("Visits", "Requests"), metric, { metric = it; selected = null }, Modifier.width(170.dp))
            }
            Spacer(Modifier.height(18.dp))
            BarChart(values, selected, { selected = it }, Modifier.fillMaxWidth().height(132.dp))
            Row(Modifier.fillMaxWidth().padding(top = 8.dp)) {
                Text(o.days.firstOrNull()?.day?.let(::dayLabel) ?: "", style = T.caption, color = C.subtle, modifier = Modifier.weight(1f))
                Text("Today", style = T.caption, color = C.subtle)
            }
        }
    }
}

// ---------- À surveiller ----------

private fun attentionItems(o: Overview): List<Attention> {
    val out = mutableListOf<Attention>()
    o.health.items.filter { it.state == "down" }.forEach {
        out += Attention(Icons.Rounded.CloudOff, C.danger, "${it.name} is down", it.lastError.ifBlank { "Not answering health checks" }, it.projectId)
    }
    val names = o.health.items.associate { it.projectId to it.name }
    o.deployments.latest.filter { it.status == "failed" }.forEach {
        out += Attention(Icons.Rounded.ErrorOutline, C.danger, "Last build failed", names[it.projectId] ?: "A project", it.projectId)
    }
    o.domains.problems.forEach {
        out += Attention(Icons.Rounded.Dns, C.warn, "${it.domain} has a problem", it.detail.ifBlank { it.projectName }, it.projectId)
    }
    o.domains.expiring.forEach {
        out += Attention(Icons.Rounded.Lock, C.warn, "Certificate for ${it.domain}", "Expires in ${it.daysLeft} days · ${it.projectName}", it.projectId)
    }
    o.cron.failing.forEach {
        out += Attention(Icons.Rounded.Schedule, C.warn, "Scheduled task \"${it.name}\" is failing", "${it.failures} failures · ${it.projectName}", it.projectId)
    }
    return out
}

@Composable
private fun AttentionRow(a: Attention, onClick: () -> Unit) {
    Panel(Modifier.fillMaxWidth(), onClick = onClick, borderColor = a.color.copy(alpha = 0.22f)) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            IconTile(a.icon, a.color)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(a.title, style = T.bodyMedium, color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(a.detail, style = T.small, color = C.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            Icon(Icons.Rounded.ChevronRight, null, tint = C.subtle)
        }
    }
}

@Composable
private fun TopSites(o: Overview, onOpenProject: (String) -> Unit) {
    val max = o.traffic.top.maxOf { it.visits }.coerceAtLeast(1)
    Panel(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(vertical = 6.dp)) {
            o.traffic.top.take(5).forEachIndexed { index, site ->
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("${index + 1}", style = T.monoSmall, color = C.subtle, modifier = Modifier.width(18.dp))
                    Column(Modifier.weight(1f)) {
                        Text(site.name, style = T.bodyMedium, color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Box(Modifier.padding(top = 6.dp).fillMaxWidth().height(4.dp).background(C.border, RoundedCornerShape(2.dp))) {
                            Box(Modifier.fillMaxWidth((site.visits.toFloat() / max).coerceIn(0.02f, 1f)).height(4.dp).background(C.brand, RoundedCornerShape(2.dp)))
                        }
                    }
                    Spacer(Modifier.width(14.dp))
                    Text(compact(site.visits), style = T.monoMedium, color = C.text)
                }
            }
        }
    }
}

@Composable
private fun HomeSkeleton() {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Skeleton(Modifier.fillMaxWidth().height(170.dp), RoundedCornerShape(16.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Skeleton(Modifier.weight(1f).height(118.dp), RoundedCornerShape(16.dp))
            Skeleton(Modifier.weight(1f).height(118.dp), RoundedCornerShape(16.dp))
        }
        Skeleton(Modifier.fillMaxWidth().height(250.dp), RoundedCornerShape(16.dp))
    }
}


/** Télécharge l'APK dans le navigateur (en-tête « attachment ») : repli quand l'installation intégrée échoue */
private fun openManualDownload(context: android.content.Context) {
    runCatching {
        val link = android.net.Uri.parse(site.fabrich.ondeplay.BuildConfig.BASE_URL.trimEnd('/') + "/api/app/latest")
        context.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, link).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
