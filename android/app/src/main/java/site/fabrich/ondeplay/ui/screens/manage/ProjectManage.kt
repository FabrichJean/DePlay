package site.fabrich.ondeplay.ui.screens.manage

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.RocketLaunch
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import site.fabrich.ondeplay.data.Project
import site.fabrich.ondeplay.data.dbl
import site.fabrich.ondeplay.data.int
import site.fabrich.ondeplay.data.items as rows
import site.fabrich.ondeplay.data.long
import site.fabrich.ondeplay.data.str
import site.fabrich.ondeplay.data.strOrNull
import site.fabrich.ondeplay.ui.components.ActionSheet
import site.fabrich.ondeplay.ui.components.Ask
import site.fabrich.ondeplay.ui.components.Hairline
import site.fabrich.ondeplay.ui.components.ListRow
import site.fabrich.ondeplay.ui.components.Panel
import site.fabrich.ondeplay.ui.components.SectionHeader
import site.fabrich.ondeplay.ui.components.UptimeStrip
import site.fabrich.ondeplay.ui.components.rememberApi
import site.fabrich.ondeplay.ui.components.rememberDoer
import site.fabrich.ondeplay.ui.components.rememberLoader
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.T

/** Réglages d'un projet : domaines, déploiement, tâches planifiées, fichiers d'un bucket, suppression */
@Composable
fun ManageSection(project: Project, onOpen: (String) -> Unit, onDeleted: () -> Unit) {
    val api = rememberApi()
    val doer = rememberDoer()
    var confirmDelete by remember { mutableStateOf(false) }
    val web = project.type == "website" || project.type == "webservice"
    val locked = project.status == "suspended"

    Column(Modifier.padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (web && !locked) UptimeCard(project.id)
        SectionHeader("Manage")
        Panel(Modifier.fillMaxWidth()) {
            Column {
                if (project.type == "bucket") {
                    ListRow("Files", subtitle = "Browse, upload, download and share", icon = Icons.Rounded.FolderOpen, onClick = { onOpen("files") })
                    Hairline(Modifier.padding(start = 66.dp))
                }
                if (web) {
                    ListRow("Domains", subtitle = "Use your own address with a free certificate", icon = Icons.Rounded.Public, tint = C.cyan, onClick = { onOpen("domains") })
                    Hairline(Modifier.padding(start = 66.dp))
                    ListRow(
                        "Deployment", icon = Icons.Rounded.RocketLaunch, tint = C.primary, onClick = { onOpen("deploy") },
                        subtitle = if (project.source == "git") "Branch, deploy on every push" else "Upload a new version",
                    )
                }
                if (project.type == "webservice") {
                    Hairline(Modifier.padding(start = 66.dp))
                    ListRow("Scheduled tasks", subtitle = "Call your service on a schedule", icon = Icons.Rounded.Schedule, tint = C.warn, onClick = { onOpen("cron") })
                }
                if (web || project.type == "bucket") Hairline(Modifier.padding(start = 66.dp))
                ListRow("Delete project", subtitle = "Removes its deployments and files for good", icon = Icons.Rounded.Delete, tint = C.danger, onClick = { confirmDelete = true })
            }
        }
    }

    if (confirmDelete) ActionSheet(
        "Delete ${project.name}?", "This removes the project, its deployments, files and domains. It can't be undone. Type the project name to confirm.",
        "Delete project", { confirmDelete = false }, {
            confirmDelete = false
            doer.run(success = "Project deleted", onDone = { ok -> if (ok) onDeleted() }) { api.call("DELETE", "/api/projects/${project.id}") }
        }, danger = true, icon = Icons.Rounded.Delete, ask = Ask("Project name", project.name, mustEqual = project.name),
    )
}

@Composable
private fun UptimeCard(id: String) {
    val api = rememberApi()
    val loader = rememberLoader(id) { api.getJson("/api/projects/$id/uptime") }
    val res by loader.state.collectAsState()
    val data = res.data ?: return
    if (!data.let { it["monitored"]?.toString() == "true" } && data.int("checks") == 0) return
    val bars = data.rows("bars").map { b -> val c = b.int("checks"); if (c == 0) null else b.int("failures").toDouble() / c }
    Panel(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row {
                Column(Modifier.weight(1f)) {
                    Text("UPTIME · 24 H", style = T.caption, color = C.subtle)
                    Text(data.dbl("uptimePercent")?.let { "$it%" } ?: "—", style = T.metric, color = C.text)
                }
                Column(horizontalAlignment = androidx.compose.ui.Alignment.End) {
                    Text("RESPONSE", style = T.caption, color = C.subtle)
                    Text(data.long("avgLatencyMs").takeIf { it > 0 }?.let { "$it ms" } ?: "—", style = T.monoMedium.copy(fontSize = 18.sp), color = C.text)
                }
            }
            UptimeStrip(bars, Modifier.fillMaxWidth().height(30.dp))
            if (data.str("state") == "down") Text("Down since ${data.str("downSince").take(16).replace('T', ' ')} · ${data.str("lastError")}", style = T.small, color = C.danger)
        }
    }
}
