package site.fabrich.ondeplay.ui.screens.admin

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Block
import androidx.compose.material.icons.rounded.Cancel
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.PauseCircle
import androidx.compose.material.icons.rounded.PlayCircle
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.RocketLaunch
import androidx.compose.material.icons.rounded.VpnKey
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.serialization.json.JsonObject
import site.fabrich.ondeplay.data.Api
import site.fabrich.ondeplay.data.bool
import site.fabrich.ondeplay.data.child
import site.fabrich.ondeplay.data.int
import site.fabrich.ondeplay.data.items as rows
import site.fabrich.ondeplay.data.long
import site.fabrich.ondeplay.data.obj
import site.fabrich.ondeplay.data.str
import site.fabrich.ondeplay.ui.bytes
import site.fabrich.ondeplay.ui.components.ActionSheet
import site.fabrich.ondeplay.ui.components.Ask
import site.fabrich.ondeplay.ui.components.Banner
import site.fabrich.ondeplay.ui.components.BannerKind
import site.fabrich.ondeplay.ui.components.Chips
import site.fabrich.ondeplay.ui.components.ErrorBanner
import site.fabrich.ondeplay.ui.components.Field
import site.fabrich.ondeplay.ui.components.Hairline
import site.fabrich.ondeplay.ui.components.ListRow
import site.fabrich.ondeplay.ui.components.Panel
import site.fabrich.ondeplay.ui.components.PrimaryButton
import site.fabrich.ondeplay.ui.components.SecondaryButton
import site.fabrich.ondeplay.ui.components.SectionHeader
import site.fabrich.ondeplay.ui.components.Sheet
import site.fabrich.ondeplay.ui.components.SubPage
import site.fabrich.ondeplay.ui.components.Tag
import site.fabrich.ondeplay.ui.components.ToggleRow
import site.fabrich.ondeplay.ui.components.rememberApi
import site.fabrich.ondeplay.ui.components.rememberDoer
import site.fabrich.ondeplay.ui.components.rememberLoader
import site.fabrich.ondeplay.ui.relative
import site.fabrich.ondeplay.ui.screens.manage.CopyLine
import site.fabrich.ondeplay.ui.screens.manage.Loading
import site.fabrich.ondeplay.ui.screens.manage.Metric
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.T

/** Une action d'administration en attente de confirmation */
private class Act(
    val title: String,
    val message: String,
    val label: String,
    val icon: ImageVector,
    val danger: Boolean = false,
    val ask: Ask? = null,
    val success: String,
    val run: suspend Api.(String) -> Unit,
)

@Composable
private fun Actions(subject: String, acts: List<Pair<String, Act?>>, onDismiss: () -> Unit, onChanged: () -> Unit, header: @Composable () -> Unit) {
    val api = rememberApi()
    val doer = rememberDoer()
    var pending by remember { mutableStateOf<Act?>(null) }
    Sheet(onDismiss) {
        Text(subject, style = T.title.copy(fontSize = 20.sp), color = C.text, maxLines = 2)
        Spacer(Modifier.height(12.dp))
        header()
        Spacer(Modifier.height(16.dp))
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            acts.forEach { (_, act) ->
                if (act != null) SecondaryButton(act.label, { pending = act }, Modifier.fillMaxWidth(), icon = act.icon, tint = if (act.danger) C.danger else C.text)
            }
        }
    }
    pending?.let { act ->
        ActionSheet(act.title, act.message, act.label, { pending = null }, { typed ->
            pending = null
            doer.run(success = act.success, onDone = { ok -> if (ok) { onChanged(); onDismiss() } }) { act.run(api, typed) }
        }, danger = act.danger, ask = act.ask, icon = act.icon, busy = doer.busy)
    }
}

@Composable
private fun TwoLine(title: String, sub: String, onClick: () -> Unit, tags: @Composable () -> Unit = {}) {
    ListRow(title, subtitle = sub, onClick = onClick, trailing = { Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { tags() } })
}

// ---------- Comptes ----------

@Composable
fun AdminUsersScreen(onBack: () -> Unit) {
    var open by remember { mutableStateOf<JsonObject?>(null) }
    var refresh by remember { mutableStateOf<() -> Unit>({}) }
    AdminList("Users", "/api/admin/users", onBack, filters = listOf("all" to "All", "suspended" to "Suspended", "owners" to "With projects"), searchable = true, empty = "No account matches.") { item, changed ->
        refresh = changed
        val user = item.child("user")
        val name = user.str("name").ifBlank { user.str("email").ifBlank { item.str("id") } }
        TwoLine(name, "${user.str("email")} · ${item.int("projects")} projects · ${bytes(item.long("storageBytes"))}", { open = item }) {
            if (item.bool("admin")) Tag("Admin", C.primary)
            if (item.bool("suspended")) Tag("Suspended", C.warn)
            if (user.bool("banned")) Tag("Banned", C.danger)
        }
    }
    open?.let { item ->
        val id = item.str("id"); val user = item.child("user"); val admin = item.bool("admin")
        val name = user.str("name").ifBlank { user.str("email") }
        Actions(
            name.ifBlank { id }, listOf(
                "suspend" to when {
                    admin -> null
                    item.bool("suspended") -> Act("Lift the suspension?", "$name can use Deplay again and their projects are republished.", "Unsuspend", Icons.Rounded.PlayCircle, success = "Account unsuspended") { call("POST", "/api/admin/users/$id/unsuspend") }
                    else -> Act("Suspend $name?", "They lose API access, their projects go offline and shells close. Give a reason; they will see it.", "Suspend account", Icons.Rounded.PauseCircle, danger = true, ask = Ask("Reason", "Abuse reported", required = true), success = "Account suspended") { reason -> call("POST", "/api/admin/users/$id/suspend", obj("reason" to reason)) }
                },
                "ban" to if (admin) null else Act(if (user.bool("banned")) "Lift the ban?" else "Ban $name?", if (user.bool("banned")) "They can sign in again." else "They can no longer sign in at all.", if (user.bool("banned")) "Unban" else "Ban account", Icons.Rounded.Block, danger = !user.bool("banned"), success = if (user.bool("banned")) "Ban lifted" else "Account banned") { call("POST", "/api/admin/users/$id/ban", obj("banned" to !user.bool("banned"))) },
                "signout" to Act("Sign out everywhere?", "All their browser sessions end. API tokens keep working.", "Sign out everywhere", Icons.Rounded.Logout, success = "Sessions ended") { call("POST", "/api/admin/users/$id/sign-out") },
                "tokens" to Act("Revoke all their tokens?", "Every CLI token of this account stops working now.", "Revoke API tokens", Icons.Rounded.VpnKey, danger = true, success = "Tokens revoked") { call("POST", "/api/admin/users/$id/revoke-tokens") },
            ), { open = null }, { refresh() },
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (user.str("email").isNotBlank()) Text(user.str("email"), style = T.body, color = C.muted)
                Row {
                    Metric("PROJECTS", item.int("projects").toString(), Modifier.weight(1f))
                    Metric("STORAGE", bytes(item.long("storageBytes")), Modifier.weight(1f))
                    Metric("TOKENS", item.int("tokens").toString(), Modifier.weight(1f))
                }
                if (item.bool("suspended")) Banner(item.str("suspendedReason").ifBlank { "Suspended" }, BannerKind.Warning, title = "Suspended")
                if (admin) Banner("Administrators can't be suspended or banned from here.", BannerKind.Info)
                if (user.str("lastSignInAt").isNotBlank()) Text("Last sign-in ${relative(user.str("lastSignInAt"))}", style = T.small, color = C.subtle)
            }
        }
    }
}

// ---------- Projets ----------

@Composable
fun AdminProjectsScreen(onBack: () -> Unit) {
    var open by remember { mutableStateOf<JsonObject?>(null) }
    var refresh by remember { mutableStateOf<() -> Unit>({}) }
    AdminList("Projects", "/api/admin/projects", onBack, filters = listOf("all" to "All", "website" to "Websites", "webservice" to "Services", "shell" to "Shells", "bucket" to "Buckets"), filterParam = "type", searchable = true, empty = "No project matches.") { item, changed ->
        refresh = changed
        val owner = item.child("owner")
        TwoLine(item.str("name"), "${owner.str("email").ifBlank { item.str("ownerId") }} · ${bytes(item.long("bytes"))}", { open = item }) {
            Tag(item.str("type"))
            val status = item.str("status")
            if (status != "live") Tag(status, if (status == "suspended") C.danger else C.warn)
        }
    }
    open?.let { item ->
        val id = item.str("id"); val name = item.str("name"); val suspended = item.str("status") == "suspended"
        Actions(
            name, listOf(
                "suspend" to if (suspended) Act("Lift the suspension?", "The project is put back online from its last deployment.", "Unsuspend", Icons.Rounded.PlayCircle, success = "Project unsuspended") { call("POST", "/api/admin/projects/$id/unsuspend") }
                else Act("Suspend $name?", "It goes offline. Give a reason; the owner will see it.", "Suspend project", Icons.Rounded.PauseCircle, danger = true, ask = Ask("Reason", "Content reported", required = true), success = "Project suspended") { reason -> call("POST", "/api/admin/projects/$id/suspend", obj("reason" to reason)) },
                "restart" to if (item.str("type") == "webservice" && !suspended) Act("Restart $name?", "The container restarts without rebuilding.", "Restart service", Icons.Rounded.Refresh, success = "Service restarted") { call("POST", "/api/admin/projects/$id/restart") } else null,
                "redeploy" to if ((item.str("type") == "website" || item.str("type") == "webservice") && !suspended) Act("Redeploy $name?", "A new build starts from the project's source.", "Redeploy", Icons.Rounded.RocketLaunch, success = "Build queued") { call("POST", "/api/admin/projects/$id/redeploy") } else null,
                "delete" to Act("Delete $name?", "Removes the project, its deployments and files for good. Type the name to confirm.", "Delete project", Icons.Rounded.Delete, danger = true, ask = Ask("Project name", name, mustEqual = name), success = "Project deleted") { call("DELETE", "/api/admin/projects/$id", obj("confirm" to name)) },
            ), { open = null }, { refresh() },
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                val owner = item.child("owner")
                Text(owner.str("email").ifBlank { item.str("ownerId") }, style = T.body, color = C.muted)
                if (item.str("url").isNotBlank()) Text(item.str("url").removePrefix("https://"), style = T.monoSmall, color = C.text)
                Row {
                    Metric("TYPE", item.str("type"), Modifier.weight(1f))
                    Metric("SIZE", bytes(item.long("bytes")), Modifier.weight(1f))
                    Metric("DEPLOYS", item.int("deployments").toString(), Modifier.weight(1f))
                }
                if (suspended) Banner(item.str("suspendedReason").ifBlank { "Suspended" }, BannerKind.Warning, title = "Suspended")
            }
        }
    }
}

// ---------- Déploiements ----------

@Composable
fun AdminDeploymentsScreen(onBack: () -> Unit) {
    var open by remember { mutableStateOf<JsonObject?>(null) }
    var refresh by remember { mutableStateOf<() -> Unit>({}) }
    AdminList("Deployments", "/api/admin/deployments", onBack, filters = listOf("all" to "All", "queued" to "Queued", "building" to "Building", "deployed" to "Deployed", "failed" to "Failed"), filterParam = "status", searchable = true) { item, changed ->
        refresh = changed
        val status = item.str("status")
        TwoLine(item.str("name"), listOf(item.str("branch"), item.str("commit").take(7), item.child("owner").str("email"), relative(item.str("createdAt"))).filter { it.isNotBlank() }.joinToString(" · "), { open = item }) {
            Tag(status, when (status) { "deployed" -> C.ok; "failed" -> C.danger; else -> C.warn })
        }
    }
    open?.let { item ->
        val id = item.str("id"); val running = item.str("status") == "queued" || item.str("status") == "building"
        Actions(
            item.str("name"), listOf("cancel" to if (running) Act("Cancel this deployment?", "A queued build is removed; a running one is stopped.", "Cancel deployment", Icons.Rounded.Cancel, danger = true, success = "Deployment cancelled") { call("POST", "/api/admin/deployments/$id/cancel") } else null),
            { open = null }, { refresh() },
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("${item.str("status")} · ${item.str("branch")} ${item.str("commit").take(7)}".trim(), style = T.monoSmall, color = C.muted)
                Text("${item.child("owner").str("email")} · ${relative(item.str("createdAt"))}${item.str("duration").takeIf { it.isNotBlank() }?.let { " · $it" } ?: ""}", style = T.small, color = C.subtle)
                if (!running) Text("Only queued or running builds can be cancelled.", style = T.small, color = C.subtle)
            }
        }
    }
}

// ---------- Conteneurs ----------

@Composable
fun AdminContainersScreen(onBack: () -> Unit) {
    var open by remember { mutableStateOf<JsonObject?>(null) }
    var refresh by remember { mutableStateOf<() -> Unit>({}) }
    AdminList("Containers", "/api/admin/containers", onBack, empty = "No container is running.") { item, changed ->
        refresh = changed
        TwoLine(item.str("name"), listOf(item.child("project").str("name"), item.child("owner").str("email"), item.str("memory")).filter { it.isNotBlank() }.joinToString(" · "), { open = item }) {
            Tag(item.str("kind"))
            Tag(item.str("state"), if (item.str("state") == "running") C.ok else C.muted)
            if (item.bool("orphan")) Tag("Orphan", C.warn)
        }
    }
    open?.let { item ->
        val name = item.str("name"); val shell = item.str("kind") == "shell"
        Actions(
            name, listOf(
                "restart" to if (!shell) Act("Restart?", "The container restarts.", "Restart", Icons.Rounded.Refresh, success = "Restarted") { call("POST", "/api/admin/containers/$name/restart") } else null,
                "stop" to Act("Stop $name?", "A live service is brought back by the worker within 30 seconds.", "Stop", Icons.Rounded.PauseCircle, success = "Stopped") { call("POST", "/api/admin/containers/$name/stop") },
                "kill" to Act("Kill $name?", "Immediate stop, no clean shutdown.", "Kill", Icons.Rounded.Block, danger = true, success = "Killed") { call("POST", "/api/admin/containers/$name/kill") },
                "remove" to Act("Remove $name?", "The container is deleted.", "Remove", Icons.Rounded.Delete, danger = true, success = "Removed") { call("POST", "/api/admin/containers/$name/remove") },
            ), { open = null }, { refresh() },
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(item.str("status"), style = T.small, color = C.muted)
                Row {
                    Metric("CPU", item.str("cpu").ifBlank { "—" }, Modifier.weight(1f))
                    Metric("MEMORY", item.str("memory").ifBlank { "—" }, Modifier.weight(1f))
                    Metric("PIDS", item.str("pids").ifBlank { "—" }, Modifier.weight(1f))
                }
            }
        }
    }
}

// ---------- Sécurité ----------

@Composable
fun AdminThreatsScreen(onBack: () -> Unit) {
    var open by remember { mutableStateOf<JsonObject?>(null) }
    var refresh by remember { mutableStateOf<() -> Unit>({}) }
    AdminList("Security", "/api/admin/threats", onBack, filters = listOf("active" to "Active", "resolved" to "Resolved", "ignored" to "Ignored"), filterParam = "status", defaultFilter = "active", searchable = true, empty = "No detection in this list.") { item, changed ->
        refresh = changed
        TwoLine(item.str("title"), "${item.str("subject")} · ×${item.int("count")} · ${relative(item.str("lastSeenAt"))}", { open = item }) {
            Tag(item.str("severity"), severityColor(item.str("severity")))
        }
    }
    open?.let { item ->
        val id = item.str("id")
        fun set(status: String, label: String, icon: ImageVector) = Act("$label this detection?", "It moves to “$status”.", label, icon, success = "Updated") { call("PATCH", "/api/admin/threats/$id", obj("status" to status)) }
        Actions(
            item.str("title"), listOf(
                "ack" to if (item.str("status") == "open") set("acknowledged", "Acknowledge", Icons.Rounded.PlayCircle) else null,
                "resolve" to set("resolved", "Resolve", Icons.Rounded.Cancel),
                "ignore" to set("ignored", "Ignore", Icons.Rounded.Block),
            ), { open = null }, { refresh() },
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Tag(item.str("severity"), severityColor(item.str("severity"))); Tag(item.str("source")); Tag(item.str("status")) }
                Text(item.str("detail"), style = T.small, color = C.muted)
                Text("Subject ${item.str("subject")} · first seen ${relative(item.str("firstSeenAt"))}", style = T.small, color = C.subtle)
            }
        }
    }
}

// ---------- Journal ----------

@Composable
fun AdminAuditScreen(onBack: () -> Unit) {
    var open by remember { mutableStateOf<JsonObject?>(null) }
    AdminList("Audit log", "/api/admin/audit", onBack, searchable = false, empty = "No entry yet.") { item, _ ->
        TwoLine(item.str("action"), "${item.str("actor")} → ${item.str("target").ifBlank { item.str("targetType") }} · ${relative(item.str("at"))}", { open = item })
    }
    open?.let { item ->
        Sheet({ open = null }) {
            Text(item.str("action"), style = T.title.copy(fontSize = 20.sp), color = C.text)
            Spacer(Modifier.height(12.dp))
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                CopyLine("Who", item.str("actor"))
                CopyLine("Target", "${item.str("targetType")} ${item.str("target")}".trim())
                CopyLine("When", item.str("at"))
                CopyLine("From", item.str("ip"))
                CopyLine("Details", item.child("details").toString())
            }
        }
    }
}

// ---------- Contrôles de la plateforme ----------

@Composable
fun AdminControlsScreen(onBack: () -> Unit) {
    val api = rememberApi()
    val doer = rememberDoer()
    val loader = rememberLoader("admin-settings") { api.getJson("/api/admin/settings") }
    val res by loader.state.collectAsState()
    val data = res.data
    var message by remember(data) { mutableStateOf(data?.child("controls")?.str("message").orEmpty()) }
    var text by remember(data) { mutableStateOf(data?.child("announcement")?.str("text").orEmpty()) }
    var level by remember(data) { mutableStateOf(data?.child("announcement")?.str("level")?.ifBlank { "info" } ?: "info") }

    fun controls(builds: Boolean, shells: Boolean, uploads: Boolean) = doer.run(success = "Saved") {
        api.call("PUT", "/api/admin/settings", obj("controls" to obj("buildsPaused" to builds, "shellsPaused" to shells, "uploadsPaused" to uploads, "message" to message)))
        loader.refresh(silent = true)
    }

    SubPage("Platform controls", onBack, refreshing = res.refreshing, onRefresh = { loader.refresh() }) {
        when {
            data == null && res.error != null -> item { ErrorBanner(res.error ?: "", { loader.refresh() }) }
            data == null -> item { Loading() }
            else -> {
                val c = data.child("controls"); val a = data.child("announcement")
                val builds = c.bool("buildsPaused"); val shells = c.bool("shellsPaused"); val uploads = c.bool("uploadsPaused")
                item { SectionHeader("Pause") }
                item("pauses") {
                    Panel(Modifier.fillMaxWidth()) {
                        Column {
                            ToggleRow("Pause deployments", "New builds wait until you resume.", builds, { controls(it, shells, uploads) })
                            Hairline(Modifier.padding(horizontal = 16.dp))
                            ToggleRow("Pause shells", "Nobody can open a terminal.", shells, { controls(builds, it, uploads) })
                            Hairline(Modifier.padding(horizontal = 16.dp))
                            ToggleRow("Pause uploads", "File and archive uploads are refused.", uploads, { controls(builds, shells, it) })
                            Column(Modifier.padding(16.dp)) { Field(message, { message = it }, label = "Message shown to users while paused", placeholder = "Maintenance until 14:00") }
                        }
                    }
                }
                item { SectionHeader("Announcement") }
                item("announcement") {
                    Panel(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Field(text, { text = it }, label = "Banner shown on every account", placeholder = "Scheduled maintenance tonight", singleLine = false, minLines = 2)
                            Chips(listOf("info" to "Info", "warning" to "Warning", "danger" to "Critical"), level, { level = it })
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                PrimaryButton(if (a.bool("enabled")) "Update" else "Publish", {
                                    doer.run(success = "Announcement published") { api.call("PUT", "/api/admin/settings", obj("announcement" to obj("enabled" to true, "level" to level, "text" to text))); loader.refresh(silent = true) }
                                }, Modifier.weight(1f), enabled = text.isNotBlank(), loading = doer.busy)
                                if (a.bool("enabled")) SecondaryButton("Hide", {
                                    doer.run(success = "Announcement hidden") { api.call("PUT", "/api/admin/settings", obj("announcement" to obj("enabled" to false, "level" to level, "text" to a.str("text")))); loader.refresh(silent = true) }
                                }, Modifier.weight(1f))
                            }
                        }
                    }
                }
            }
        }
    }
}

// ---------- Application Android ----------

@Composable
fun AdminAndroidScreen(onBack: () -> Unit) {
    val api = rememberApi()
    val doer = rememberDoer()
    val loader = rememberLoader("admin-app") { api.getJson("/api/admin/app") }
    val res by loader.state.collectAsState()
    val data = res.data
    var revokeAll by remember { mutableStateOf(false) }

    SubPage("Android app", onBack, refreshing = res.refreshing, onRefresh = { loader.refresh() }) {
        when {
            data == null && res.error != null -> item { ErrorBanner(res.error ?: "", { loader.refresh() }) }
            data == null -> item { Loading() }
            else -> {
                val stats = data.child("stats").child("7d")
                item("stats") {
                    Panel(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("LAST 7 DAYS", style = T.caption, color = C.subtle)
                            Row {
                                Metric("LINKS", stats.long("links").toString(), Modifier.weight(1f))
                                Metric("DOWNLOADS", stats.long("downloads").toString(), Modifier.weight(1f))
                                Metric("COMPLETED", stats.long("completed").toString(), Modifier.weight(1f))
                            }
                        }
                    }
                }
                item { SectionHeader("Versions") }
                val releases = data.rows("releases")
                if (releases.isEmpty()) item { Text("No version uploaded yet. Upload an APK from the web administration.", style = T.small, color = C.muted) }
                items(releases.size, key = { releases[it].str("id") }) { i ->
                    val r = releases[i]; val id = r.str("id"); val published = r.bool("published")
                    Panel(Modifier.fillMaxWidth()) {
                        Column {
                            Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Row {
                                    Text("Version ${r.str("versionName")}", style = T.bodySemi, color = C.text, modifier = Modifier.weight(1f))
                                    if (published) Tag("Published", C.ok)
                                }
                                Text("${bytes(r.long("bytes"))} · ${r.int("downloads")} downloads · uploaded ${relative(r.str("uploadedAt"))}", style = T.small, color = C.muted)
                                Text(r.str("sha256").take(24) + "…", style = T.monoSmall, color = C.subtle)
                            }
                            Column(Modifier.padding(14.dp)) {
                                SecondaryButton(if (published) "Withdraw from the site" else "Publish on the site", {
                                    doer.run(success = if (published) "Withdrawn" else "Published") { api.call("PUT", "/api/admin/app/releases/$id", obj("published" to !published)); loader.refresh(silent = true) }
                                }, Modifier.fillMaxWidth())
                            }
                        }
                    }
                }
                item("links") {
                    SecondaryButton("Revoke every active download link", { revokeAll = true }, Modifier.fillMaxWidth(), tint = C.danger)
                }
            }
        }
    }
    if (revokeAll) ActionSheet("Revoke all links?", "Every download link not yet used up stops working. Visitors can ask for a new one.", "Revoke links", { revokeAll = false }, {
        revokeAll = false
        doer.run(success = "Links revoked") { api.call("POST", "/api/admin/app/links/revoke-all"); loader.refresh(silent = true) }
    }, danger = true)
}
