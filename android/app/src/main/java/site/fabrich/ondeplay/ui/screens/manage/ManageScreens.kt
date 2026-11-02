package site.fabrich.ondeplay.ui.screens.manage

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.FolderZip
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import okhttp3.MediaType.Companion.toMediaType
import site.fabrich.ondeplay.ToastKind
import site.fabrich.ondeplay.data.bool
import site.fabrich.ondeplay.data.child
import site.fabrich.ondeplay.data.dbl
import site.fabrich.ondeplay.data.int
import site.fabrich.ondeplay.data.items as rows
import site.fabrich.ondeplay.data.long
import site.fabrich.ondeplay.data.obj
import site.fabrich.ondeplay.data.str
import site.fabrich.ondeplay.data.strings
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
import site.fabrich.ondeplay.ui.components.Picked
import site.fabrich.ondeplay.ui.components.PrimaryButton
import site.fabrich.ondeplay.ui.components.SecondaryButton
import site.fabrich.ondeplay.ui.components.SectionHeader
import site.fabrich.ondeplay.ui.components.Sheet
import site.fabrich.ondeplay.ui.components.Skeleton
import site.fabrich.ondeplay.ui.components.SubPage
import site.fabrich.ondeplay.ui.components.Tag
import site.fabrich.ondeplay.ui.components.ToggleRow
import site.fabrich.ondeplay.ui.components.UriBody
import site.fabrich.ondeplay.ui.components.describe
import site.fabrich.ondeplay.ui.components.pressable
import site.fabrich.ondeplay.ui.components.rememberApi
import site.fabrich.ondeplay.ui.components.rememberDoer
import site.fabrich.ondeplay.ui.components.rememberLoader
import site.fabrich.ondeplay.ui.components.toast
import site.fabrich.ondeplay.ui.relative
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.Shapes
import site.fabrich.ondeplay.ui.theme.T

@Composable
fun Loading() {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) { repeat(3) { Skeleton(Modifier.fillMaxWidth().height(84.dp), Shapes.card) } }
}

/** Valeur monospace avec bouton de copie (enregistrements DNS, secrets, adresses) */
@Composable
fun CopyLine(label: String, value: String) {
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(label, style = T.caption, color = C.subtle)
            Text(value, style = T.monoSmall, color = C.text, maxLines = 4)
        }
        Spacer(Modifier.width(8.dp))
        Box(
            Modifier.size(40.dp).clip(CircleShape).pressable { clipboard.setText(AnnotatedString(value)); context.toast("Copied", ToastKind.Success) },
            contentAlignment = Alignment.Center,
        ) { Icon(Icons.Rounded.ContentCopy, "Copy $label", Modifier.size(18.dp), tint = C.muted) }
    }
}

private fun statusColor(status: String) = when (status) { "active" -> C.ok; "error" -> C.danger; else -> C.warn }

// ---------- Domaines personnalisés ----------

@Composable
fun DomainsScreen(id: String, onBack: () -> Unit) {
    val api = rememberApi()
    val doer = rememberDoer()
    val loader = rememberLoader(id) { api.getJson("/api/projects/$id/domains") }
    val res by loader.state.collectAsState()
    var domain by rememberSaveable { mutableStateOf("") }
    var removing by remember { mutableStateOf<String?>(null) }
    val data = res.data

    SubPage("Domains", onBack, refreshing = res.refreshing, onRefresh = { loader.refresh() }) {
        when {
            data == null && res.error != null -> item { ErrorBanner(res.error ?: "", { loader.refresh() }) }
            data == null -> item { Loading() }
            else -> {
                if (!data.bool("available")) item { Banner(data.str("unavailableReason").ifBlank { "Custom domains are not set up on this server." }, BannerKind.Warning) }
                else item("add") {
                    Panel(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Field(domain, { domain = it.trim().lowercase() }, label = "Add a domain", placeholder = "www.example.com", mono = true, hint = "Up to ${data.int("max")} per project. You'll add a DNS record to prove you own it.")
                            PrimaryButton("Add domain", {
                                doer.run(success = "Domain added — now add the DNS records") { api.call("POST", "/api/projects/$id/domains", obj("domain" to domain)); domain = ""; loader.refresh(silent = true) }
                            }, Modifier.fillMaxWidth(), icon = Icons.Rounded.Add, loading = doer.busy, enabled = domain.contains('.'))
                        }
                    }
                }
                val list = data.rows("domains")
                if (list.isEmpty()) item { Text("No custom domain yet. Your project stays available at its Deplay address.", style = T.small, color = C.muted) }
                items(list.size, key = { list[it].str("id") }) { i ->
                    val d = list[i]
                    val status = d.str("status")
                    Panel(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(d.str("domain"), style = T.monoMedium, color = C.text, modifier = Modifier.weight(1f))
                                Tag(when (status) { "active" -> "Active"; "error" -> "Error"; "issuing" -> "Issuing certificate"; else -> "Waiting for DNS" }, statusColor(status))
                            }
                            if (d.str("detail").isNotBlank()) Text(d.str("detail"), style = T.small, color = C.muted)
                            if (status != "active") {
                                Hairline()
                                Text("Add these records at your DNS provider", style = T.smallMedium, color = C.text)
                                CopyLine("TXT name", d.str("txtName"))
                                CopyLine("TXT value", d.str("txtValue"))
                                val ips = data.strings("serverIps")
                                if (ips.isNotEmpty()) CopyLine("A record (root domain) →", ips.joinToString(", "))
                                CopyLine("CNAME (subdomain) →", data.str("cnameTarget"))
                            } else if (d.str("certExpiresAt").isNotBlank()) {
                                Text("Certificate renews automatically · expires ${relative(d.str("certExpiresAt")).ifBlank { d.str("certExpiresAt").take(10) }}", style = T.small, color = C.muted)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                if (status != "active") SecondaryButton("Check now", { doer.run(success = "Checking…") { api.call("POST", "/api/projects/$id/domains/${d.str("id")}/check"); loader.refresh(silent = true) } }, Modifier.weight(1f), icon = Icons.Rounded.Refresh)
                                SecondaryButton("Remove", { removing = d.str("id") }, Modifier.weight(1f), icon = Icons.Rounded.Delete, tint = C.danger)
                            }
                        }
                    }
                }
            }
        }
    }
    removing?.let { domainId ->
        ActionSheet("Remove this domain?", "The address stops serving this project. The DNS records stay at your provider.", "Remove", { removing = null }, {
            removing = null
            doer.run(success = "Domain removed") { api.call("DELETE", "/api/projects/$id/domains/$domainId"); loader.refresh(silent = true) }
        }, danger = true, icon = Icons.Rounded.Delete)
    }
}

// ---------- Tâches planifiées ----------

@Composable
fun CronScreen(id: String, onBack: () -> Unit) {
    val api = rememberApi()
    val doer = rememberDoer()
    val loader = rememberLoader(id) { api.getJson("/api/projects/$id/cron") }
    val res by loader.state.collectAsState()
    var form by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf<String?>(null) }
    var secret by remember { mutableStateOf<String?>(null) }
    val data = res.data

    SubPage("Scheduled tasks", onBack, refreshing = res.refreshing, onRefresh = { loader.refresh() }, actions = {
        Box(Modifier.size(44.dp).clip(CircleShape).pressable { form = true }, contentAlignment = Alignment.Center) { Icon(Icons.Rounded.Add, "New task", tint = C.text) }
    }) {
        when {
            data == null && res.error != null -> item { ErrorBanner(res.error ?: "", { loader.refresh() }) }
            data == null -> item { Loading() }
            else -> {
                item { Banner("Deplay calls a path of your service on a schedule. Each call carries the header x-deplay-cron-secret; your service receives the value in DEPLAY_CRON_SECRET.", BannerKind.Info) }
                val jobs = data.rows("jobs")
                if (jobs.isEmpty()) item { Text("No task yet. Tap + to add one.", style = T.small, color = C.muted) }
                items(jobs.size, key = { jobs[it].str("id") }) { i ->
                    val job = jobs[i]
                    val failing = job.int("failures") > 0
                    Panel(Modifier.fillMaxWidth(), borderColor = if (failing) C.danger.copy(alpha = 0.3f) else C.border) {
                        Column {
                            Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(job.str("name"), style = T.bodySemi, color = C.text, modifier = Modifier.weight(1f))
                                    if (failing) Tag("Failing", C.danger) else if (!job.bool("enabled")) Tag("Paused", C.muted)
                                }
                                Text("${job.str("method")} ${job.str("path")}", style = T.monoSmall, color = C.muted)
                                Text("${job.str("description")}  ·  ${job.str("schedule")}", style = T.small, color = C.muted)
                                val last = job.str("lastRunAt")
                                if (last.isNotBlank()) Text("Last run ${relative(last)} · ${job.str("lastStatus")}${job.long("lastCode").takeIf { it > 0 }?.let { " ($it)" } ?: ""}", style = T.small, color = if (failing) C.danger else C.subtle)
                                val next = job.str("nextRunAt")
                                if (next.isNotBlank()) Text("Next run ${relative(next)}", style = T.small, color = C.subtle)
                            }
                            ToggleRow("Enabled", null, job.bool("enabled"), { on -> doer.run { api.call("PATCH", "/api/projects/$id/cron/${job.str("id")}", obj("enabled" to on)); loader.refresh(silent = true) } })
                            Row(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                SecondaryButton("Run now", { doer.run(success = "Task queued") { api.call("POST", "/api/projects/$id/cron/${job.str("id")}/run"); loader.refresh(silent = true) } }, Modifier.weight(1f), icon = Icons.Rounded.PlayArrow, enabled = job.bool("enabled"))
                                SecondaryButton("Delete", { deleting = job.str("id") }, Modifier.weight(1f), icon = Icons.Rounded.Delete, tint = C.danger)
                            }
                        }
                    }
                }
            }
        }
    }

    if (form) NewCronSheet(onDismiss = { form = false }, busy = doer.busy) { name, schedule, method, path ->
        doer.run(success = "Task created", onDone = { ok -> if (ok) form = false }) {
            val created = api.call("POST", "/api/projects/$id/cron", obj("name" to name, "schedule" to schedule, "method" to method, "path" to path)).obj
            loader.refresh(silent = true)
            if (created.bool("secretCreated")) secret = "created"
        }
    }
    deleting?.let { jobId ->
        ActionSheet("Delete this task?", "It stops running immediately.", "Delete", { deleting = null }, {
            deleting = null
            doer.run(success = "Task deleted") { api.call("DELETE", "/api/projects/$id/cron/$jobId"); loader.refresh(silent = true) }
        }, danger = true, icon = Icons.Rounded.Delete)
    }
    if (secret != null) Sheet({ secret = null }) {
        Text("Cron secret created", style = T.title.copy(fontSize = 22.sp), color = C.text)
        Text("Your service receives it as DEPLAY_CRON_SECRET after its next deployment. Check the x-deplay-cron-secret header on the path you scheduled so only Deplay can call it.", style = T.body, color = C.muted, modifier = Modifier.padding(vertical = 12.dp))
        PrimaryButton("Got it", { secret = null }, Modifier.fillMaxWidth())
    }
}

@Composable
private fun NewCronSheet(onDismiss: () -> Unit, busy: Boolean, onSave: (String, String, String, String) -> Unit) {
    var name by remember { mutableStateOf("") }
    var schedule by remember { mutableStateOf("*/15 * * * *") }
    var method by remember { mutableStateOf("POST") }
    var path by remember { mutableStateOf("/api/") }
    Sheet(onDismiss) {
        Text("New scheduled task", style = T.title.copy(fontSize = 22.sp), color = C.text)
        Spacer(Modifier.height(14.dp))
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Field(name, { name = it }, label = "Name", placeholder = "Clean up old sessions")
            Field(schedule, { schedule = it }, label = "Schedule (cron)", mono = true, hint = "Minute hour day month weekday — for example 0 3 * * * runs every day at 03:00.")
            Chips(listOf("*/5 * * * *" to "5 min", "0 * * * *" to "Hourly", "0 3 * * *" to "Daily 03:00", "0 0 * * 1" to "Weekly"), schedule, { schedule = it })
            Chips(listOf("POST" to "POST", "GET" to "GET"), method, { method = it })
            Field(path, { path = it.trim() }, label = "Path", placeholder = "/api/cleanup", mono = true)
            PrimaryButton("Create task", { onSave(name, schedule, method, path) }, Modifier.fillMaxWidth(), loading = busy, enabled = name.isNotBlank() && path.startsWith("/") && schedule.isNotBlank())
        }
    }
}

// ---------- Déploiement automatique, branche, nouvelle version ----------

@Composable
fun DeploySettingsScreen(id: String, source: String, type: String, onBack: () -> Unit, onDeployed: () -> Unit) {
    val api = rememberApi()
    val context = LocalContext.current
    val doer = rememberDoer()
    val git = source == "git"
    val loader = rememberLoader(id) { if (git) api.getJson("/api/projects/$id/git") else null }
    val res by loader.state.collectAsState()
    val data = res.data
    var branch by remember(data) { mutableStateOf(data?.str("branch").orEmpty()) }
    var reveal by remember { mutableStateOf<Pair<String, String>?>(null) }
    var picked by remember { mutableStateOf<Picked?>(null) }
    val zip = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri -> if (uri != null) picked = context.describe(uri) }

    SubPage("Deployment", onBack, refreshing = res.refreshing, onRefresh = if (git) ({ loader.refresh() }) else null) {
        if (git) {
            when {
                data == null && res.error != null -> item { ErrorBanner(res.error ?: "", { loader.refresh() }) }
                data == null -> item { Loading() }
                else -> {
                    item("branch") {
                        Panel(Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text(data.str("repository"), style = T.monoMedium, color = C.text)
                                Field(branch, { branch = it.trim() }, label = "Deployed branch", mono = true, hint = "The next deployment, and automatic ones, use this branch.")
                                PrimaryButton("Save branch", { doer.run(success = "Branch saved") { api.call("PUT", "/api/projects/$id/branch", obj("branch" to branch)); loader.refresh(silent = true) } }, Modifier.fillMaxWidth(), loading = doer.busy, enabled = branch.isNotBlank() && branch != data.str("branch"))
                            }
                        }
                    }
                    if (data.bool("supported")) {
                        item("auto") {
                            Panel(Modifier.fillMaxWidth()) {
                                Column {
                                    ToggleRow("Deploy on every push", "Deplay rebuilds when you push to the branch. Needs a webhook on the GitHub repository.", data.bool("autoDeploy"), { on ->
                                        doer.run {
                                            val answer = api.call("PUT", "/api/projects/$id/git", obj("autoDeploy" to on)).obj
                                            if (on && answer.str("secret").isNotBlank()) reveal = answer.str("webhookUrl") to answer.str("secret")
                                            loader.refresh(silent = true)
                                        }
                                    })
                                    if (data.bool("autoDeploy")) {
                                        Hairline(Modifier.padding(horizontal = 16.dp))
                                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                            CopyLine("Webhook URL (GitHub → Settings → Webhooks)", data.str("webhookUrl"))
                                            Text(if (data.bool("secretSet")) "The secret was shown once when you enabled this. Turn it off and on again to get a new one." else "", style = T.small, color = C.subtle)
                                        }
                                    }
                                }
                            }
                        }
                        val deliveries = data.rows("deliveries")
                        if (deliveries.isNotEmpty()) {
                            item { SectionHeader("Recent deliveries") }
                            item("deliveries") {
                                Panel(Modifier.fillMaxWidth()) {
                                    Column {
                                        deliveries.take(8).forEachIndexed { i, d ->
                                            ListRow(d.str("outcome").replaceFirstChar { it.uppercase() }, subtitle = listOf(d.str("ref").removePrefix("refs/heads/"), d.str("commit").take(7), relative(d.str("createdAt"))).filter { it.isNotBlank() }.joinToString(" · "), mono = false)
                                            if (i < minOf(deliveries.size, 8) - 1) Hairline(Modifier.padding(horizontal = 14.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } else if (type == "website") {
            item {
                Panel(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("Upload a new version", style = T.heading, color = C.text)
                        Text("Pick a ZIP of the project's files. It replaces the current sources and starts a new build; the live site keeps running until it succeeds.", style = T.small, color = C.muted)
                        Panel(Modifier.fillMaxWidth(), onClick = { zip.launch(arrayOf("application/zip", "application/x-zip-compressed", "application/octet-stream")) }) {
                            ListRow(picked?.name ?: "Choose a ZIP file", icon = Icons.Rounded.FolderZip, subtitle = picked?.size?.takeIf { it >= 0 }?.let { bytes(it) } ?: "Up to 200 MB")
                        }
                        PrimaryButton("Upload & deploy", {
                            val file = picked ?: return@PrimaryButton
                            doer.run(success = "Uploaded — the build has started", onDone = { ok -> if (ok) onDeployed() }) {
                                val body = UriBody(context.contentResolver, file.uri, "application/zip".toMediaType(), file.size)
                                api.upload(api.multipartRequest("/api/projects/$id/upload", null, body, file.name))
                            }
                        }, Modifier.fillMaxWidth(), loading = doer.busy, enabled = picked != null)
                    }
                }
            }
        } else item { Banner("This project has nothing to configure here.", BannerKind.Info) }
    }

    reveal?.let { (url, secret) ->
        Sheet({ reveal = null }) {
            Text("Set up the GitHub webhook", style = T.title.copy(fontSize = 22.sp), color = C.text)
            Text("In the repository: Settings → Webhooks → Add webhook. Content type application/json, event: push. The secret is shown only now.", style = T.body, color = C.muted, modifier = Modifier.padding(vertical = 12.dp))
            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                CopyLine("Payload URL", url)
                CopyLine("Secret", secret)
                PrimaryButton("Done", { reveal = null }, Modifier.fillMaxWidth())
            }
        }
    }
}

// ---------- Usage ----------

@Composable
fun UsageScreen(onBack: () -> Unit) {
    val api = rememberApi()
    val loader = rememberLoader("usage") { api.getJson("/api/usage") }
    val res by loader.state.collectAsState()
    val data = res.data
    SubPage("Usage", onBack, refreshing = res.refreshing, onRefresh = { loader.refresh() }) {
        when {
            data == null && res.error != null -> item { ErrorBanner(res.error ?: "", { loader.refresh() }) }
            data == null -> item { Loading() }
            else -> {
                val storage = data.child("storage")
                item("storage") {
                    Panel(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(18.dp)) {
                            Row(verticalAlignment = Alignment.Bottom) {
                                Text("Storage", style = T.bodySemi, color = C.text, modifier = Modifier.weight(1f))
                                Text(bytes(storage.long("usedBytes")), style = T.monoMedium, color = C.text)
                                Text("  of ${bytes(storage.long("quotaBytes"))}", style = T.monoSmall, color = C.muted)
                            }
                            Spacer(Modifier.height(12.dp))
                            site.fabrich.ondeplay.ui.screens.Meter(((storage.dbl("percent") ?: 0.0) / 100.0).toFloat().coerceIn(0f, 1f))
                            storage.rows("byType").filter { it.long("bytes") > 0 || it.int("count") > 0 }.forEach { t ->
                                Row(Modifier.padding(top = 10.dp)) {
                                    Text(t.str("type").replaceFirstChar { it.uppercase() } + " · ${t.int("count")}", style = T.small, color = C.muted, modifier = Modifier.weight(1f))
                                    Text(bytes(t.long("bytes")), style = T.monoSmall, color = C.text)
                                }
                            }
                        }
                    }
                }
                item { SectionHeader("Last 14 days") }
                val projects = data.rows("projects")
                items(projects.size, key = { projects[it].str("id") }) { i ->
                    val p = projects[i]
                    Panel(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row { Text(p.str("name"), style = T.bodySemi, color = C.text, modifier = Modifier.weight(1f)); Tag(p.str("type")) }
                            Row {
                                Metric("VISITS", p.long("visits").toString(), Modifier.weight(1f))
                                Metric("REQUESTS", p.long("requests").toString(), Modifier.weight(1f))
                                Metric("ERRORS", p.long("errors").toString(), Modifier.weight(1f))
                                Metric("STORAGE", bytes(p.long("storageBytes")), Modifier.weight(1f))
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun Metric(label: String, value: String, modifier: Modifier = Modifier) {
    Column(modifier) {
        Text(label, style = T.caption, color = C.subtle)
        Text(value, style = T.monoMedium, color = C.text, modifier = Modifier.padding(top = 2.dp))
    }
}

// ---------- Notifications ----------

@Composable
fun NotificationsScreen(onBack: () -> Unit) {
    val api = rememberApi()
    val doer = rememberDoer()
    val loader = rememberLoader("prefs") { api.getJson("/api/notifications/prefs") }
    val res by loader.state.collectAsState()
    val data = res.data
    var hook by rememberSaveable { mutableStateOf("") }

    fun save(vararg changes: Pair<String, Any?>, ok: String? = null) = doer.run(success = ok) { api.call("PUT", "/api/notifications/prefs", obj(*changes)); loader.refresh(silent = true) }

    SubPage("Notifications", onBack, refreshing = res.refreshing, onRefresh = { loader.refresh() }) {
        when {
            data == null && res.error != null -> item { ErrorBanner(res.error ?: "", { loader.refresh() }) }
            data == null -> item { Loading() }
            else -> {
                item("channels") {
                    Panel(Modifier.fillMaxWidth()) {
                        Column {
                            ToggleRow("E-mail", if (data.bool("emailAvailable")) (data.str("accountEmail").ifBlank { "Needs a verified primary address on your account" }) else "E-mail delivery isn't set up on this server", data.bool("emailEnabled"), { save("emailEnabled" to it) }, enabled = data.bool("emailAvailable"))
                            Hairline(Modifier.padding(horizontal = 16.dp))
                            ToggleRow("Webhook", if (data.bool("webhookSet")) "Sends to ${data.str("webhookHost")}" else "Slack, Discord or any HTTPS endpoint", data.bool("webhookEnabled"), { save("webhookEnabled" to it) }, enabled = data.bool("webhookSet"))
                        }
                    }
                }
                item("hook") {
                    Panel(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Field(hook, { hook = it.trim() }, label = if (data.bool("webhookSet")) "Replace the webhook address" else "Webhook address", placeholder = "https://hooks.slack.com/…", mono = true, hint = "Stored encrypted; only the host is shown afterwards.")
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                PrimaryButton("Save", { save("webhookUrl" to hook, "webhookEnabled" to true, ok = "Webhook saved"); hook = "" }, Modifier.weight(1f), enabled = hook.startsWith("https://"), loading = doer.busy)
                                SecondaryButton("Send a test", { doer.run(success = "Test sent") { api.call("POST", "/api/notifications/test") } }, Modifier.weight(1f))
                            }
                        }
                    }
                }
                item { SectionHeader("Tell me when") }
                val selected = data.strings("events").toSet()
                val catalog = data.rows("catalog")
                item("events") {
                    Panel(Modifier.fillMaxWidth()) {
                        Column {
                            catalog.forEachIndexed { i, e ->
                                val key = e.str("key")
                                ToggleRow(e.str("label"), e.str("hint"), key in selected, { on ->
                                    val next = if (on) selected + key else selected - key
                                    save("events" to buildJsonArray { next.forEach { add(JsonPrimitive(it)) } })
                                })
                                if (i < catalog.lastIndex) Hairline(Modifier.padding(horizontal = 16.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}
