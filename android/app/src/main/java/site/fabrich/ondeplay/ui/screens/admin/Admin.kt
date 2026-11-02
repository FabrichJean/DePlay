package site.fabrich.ondeplay.ui.screens.admin

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Apps
import androidx.compose.material.icons.rounded.Android
import androidx.compose.material.icons.rounded.Block
import androidx.compose.material.icons.rounded.Dns
import androidx.compose.material.icons.rounded.Group
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.Storage
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import site.fabrich.ondeplay.data.ApiException
import site.fabrich.ondeplay.data.bool
import site.fabrich.ondeplay.data.child
import site.fabrich.ondeplay.data.int
import site.fabrich.ondeplay.data.items as rows
import site.fabrich.ondeplay.data.long
import site.fabrich.ondeplay.data.obj
import site.fabrich.ondeplay.data.str
import site.fabrich.ondeplay.data.strOrNull
import site.fabrich.ondeplay.ui.bytes
import site.fabrich.ondeplay.ui.components.Banner
import site.fabrich.ondeplay.ui.components.BannerKind
import site.fabrich.ondeplay.ui.components.Chips
import site.fabrich.ondeplay.ui.components.ErrorBanner
import site.fabrich.ondeplay.ui.components.Hairline
import site.fabrich.ondeplay.ui.components.ListRow
import site.fabrich.ondeplay.ui.components.Panel
import site.fabrich.ondeplay.ui.components.SecondaryButton
import site.fabrich.ondeplay.ui.components.SectionHeader
import site.fabrich.ondeplay.ui.components.SubPage
import site.fabrich.ondeplay.ui.components.Tag
import site.fabrich.ondeplay.ui.components.rememberApi
import site.fabrich.ondeplay.ui.components.rememberLoader
import site.fabrich.ondeplay.ui.relative
import site.fabrich.ondeplay.ui.screens.SearchField
import site.fabrich.ondeplay.ui.screens.manage.Loading
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.T
import site.fabrich.ondeplay.state.AppViewModel
import site.fabrich.ondeplay.ui.components.LocalAppVm
import java.net.URLEncoder

fun q(value: String): String = URLEncoder.encode(value, "UTF-8")

fun severityColor(level: String): Color = when (level) { "critical", "danger" -> C.danger; "high" -> Color(0xFFFB923C); "medium", "warning" -> C.warn; "low", "info" -> C.primary; else -> C.muted }

/** Liste paginée de l'administration : les résultats s'accumulent page après page */
class Paged(private val scope: kotlinx.coroutines.CoroutineScope, private val onUnauthorized: () -> Unit, private val fetch: suspend (page: Int) -> JsonObject) {
    val items = mutableStateListOf<JsonObject>()
    var total by mutableStateOf(0)
    var page by mutableStateOf(0)
    var loading by mutableStateOf(false)
    var error by mutableStateOf<String?>(null)
    val more get() = items.size < total

    fun refresh() { scope.launch { load(true) } }
    fun more() { scope.launch { load(false) } }

    suspend fun load(reset: Boolean) {
        if (loading) return
        loading = true
        error = null
        try {
            val next = if (reset) 1 else page + 1
            val data = fetch(next)
            if (reset) items.clear()
            items.addAll(data.rows("items"))
            total = data.int("total", items.size)
            page = next
        } catch (e: ApiException) {
            if (e.code == 401) onUnauthorized() else error = if (e.code == 404) "This token can't open the administration. Create an administration token in Settings → CLI tokens." else e.message
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            error = "Unexpected response from Deplay."
        } finally {
            loading = false
        }
    }
}

@Composable
fun rememberPaged(path: String, vararg params: Pair<String, String>, pageSize: Int = 25): Paged {
    val api = rememberApi()
    val vm = LocalAppVm.current
    val scope = rememberCoroutineScope()
    val query = params.filter { it.second.isNotBlank() && it.second != "all" }.joinToString("") { "&${it.first}=${q(it.second)}" }
    val paged = remember(path, query) { Paged(scope, { vm?.unauthorized() }) { page -> api.getJson("$path?page=$page&pageSize=$pageSize$query") } }
    LaunchedEffect(paged) { paged.load(true) }
    return paged
}

/** Écran-liste administrateur : barre de recherche et filtres facultatifs, lignes fournies par l'appelant */
@Composable
fun AdminList(
    title: String,
    path: String,
    onBack: () -> Unit,
    filters: List<Pair<String, String>> = emptyList(),
    filterParam: String = "filter",
    defaultFilter: String = "all",
    searchable: Boolean = false,
    empty: String = "Nothing here.",
    row: @Composable (JsonObject, onChanged: () -> Unit) -> Unit,
) {
    var query by rememberSaveable { mutableStateOf("") }
    var filter by rememberSaveable { mutableStateOf(defaultFilter) }
    var debounced by remember { mutableStateOf("") }
    LaunchedEffect(query) { kotlinx.coroutines.delay(350); debounced = query.trim() }
    val paged = rememberPaged(path, "q" to debounced, filterParam to filter)

    SubPage(title, onBack, refreshing = false, onRefresh = { paged.refresh() }) {
        if (searchable) item("search") { SearchField(query, { query = it }, "Search") }
        if (filters.isNotEmpty()) item("filters") { Chips(filters, filter, { filter = it }) }
        when {
            paged.items.isEmpty() && paged.error != null -> item("error") { ErrorBanner(paged.error ?: "", { paged.refresh() }) }
            paged.items.isEmpty() && paged.loading -> item("loading") { Loading() }
            paged.items.isEmpty() -> item("empty") { Text(empty, style = T.small, color = C.muted) }
            else -> {
                item("count") { Text("${paged.total} total", style = T.small, color = C.subtle) }
                items(paged.items.size) { i -> Panel(Modifier.fillMaxWidth()) { row(paged.items[i]) { paged.refresh() } } }
                if (paged.more) item("more") { SecondaryButton(if (paged.loading) "Loading…" else "Load more", { paged.more() }, Modifier.fillMaxWidth()) }
            }
        }
    }
}

// ---------- Accueil de l'administration ----------

@Composable
fun AdminHomeScreen(onBack: () -> Unit, onOpen: (String) -> Unit) {
    val api = rememberApi()
    val loader = rememberLoader("admin-overview") { api.getJson("/api/admin/overview") }
    val res by loader.state.collectAsState()
    val data = res.data

    SubPage("Administration", onBack, refreshing = res.refreshing, onRefresh = { loader.refresh() }) {
        when {
            data == null && res.error != null -> item { ErrorBanner(if (res.error!!.contains("Not found")) "This token can't open the administration. Create an administration token in Settings → CLI tokens." else res.error ?: "", { loader.refresh() }) }
            data == null -> item { Loading() }
            else -> {
                data.rows("alerts").forEachIndexed { i, a ->
                    item("alert$i") { Banner(a.str("text"), when (a.str("level")) { "danger" -> BannerKind.Danger; "warning" -> BannerKind.Warning; else -> BannerKind.Info }) }
                }
                val users = data.child("users"); val projects = data.child("projects"); val deployments = data.child("deployments"); val storage = data.child("storage"); val runtime = data.child("runtime")
                item("kpi1") {
                    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Kpi("ACCOUNTS", users.long("total").toString(), "${users.int("newThisWeek")} new this week", Modifier.weight(1f))
                        Kpi("PROJECTS", projects.long("total").toString(), "${projects.int("live")} live · ${projects.int("building")} building", Modifier.weight(1f))
                    }
                }
                item("kpi2") {
                    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Kpi("DEPLOYS 24H", deployments.long("deployed24h").toString(), "${deployments.int("failed24h")} failed · ${deployments.int("queued")} queued", Modifier.weight(1f))
                        val disk = storage.child("disk")
                        Kpi("STORAGE", bytes(storage.long("bytes")), if (disk.int("percent") > 0) "disk ${disk.int("percent")}% full" else "${storage.long("files")} files", Modifier.weight(1f))
                    }
                }
                item("runtime") {
                    Panel(Modifier.fillMaxWidth()) {
                        Column {
                            ListRow("Build worker", subtitle = "${runtime.child("worker").int("activeBuilds")} building", trailing = { Tag(if (runtime.child("worker").bool("alive")) "Running" else "Down", if (runtime.child("worker").bool("alive")) C.ok else C.danger) })
                            Hairline(Modifier.padding(horizontal = 14.dp))
                            ListRow("Shell server", subtitle = "${runtime.child("shell").int("sessions")} sessions", trailing = { Tag(if (runtime.child("shell").bool("alive")) "Running" else "Down", if (runtime.child("shell").bool("alive")) C.ok else C.danger) })
                        }
                    }
                }
                item { SectionHeader("Manage") }
                item("nav") {
                    Panel(Modifier.fillMaxWidth()) {
                        Column {
                            val entries = listOf(
                                Triple("Users", "Suspend, ban, limits, tokens" to "admin/users", Icons.Rounded.Group),
                                Triple("Projects", "Every project on the platform" to "admin/projects", Icons.Rounded.Apps),
                                Triple("Deployments", "Queue, builds and failures" to "admin/deployments", Icons.Rounded.Layers),
                                Triple("Containers", "Services and shells running now" to "admin/containers", Icons.Rounded.Dns),
                                Triple("Security", "Threats detected by the sentinel" to "admin/threats", Icons.Rounded.Shield),
                                Triple("Audit log", "Who did what, tamper-evident" to "admin/audit", Icons.Rounded.History),
                                Triple("Platform controls", "Announcement, pauses" to "admin/controls", Icons.Rounded.Tune),
                                Triple("Android app", "Versions and download links" to "admin/android", Icons.Rounded.Android),
                            )
                            entries.forEachIndexed { i, (title, sub, icon) ->
                                ListRow(title, subtitle = sub.first, icon = icon, onClick = { onOpen(sub.second) })
                                if (i < entries.lastIndex) Hairline(Modifier.padding(start = 66.dp))
                            }
                        }
                    }
                }
                val audit = data.rows("recentAudit")
                if (audit.isNotEmpty()) {
                    item { SectionHeader("Recent activity") }
                    item("audit") {
                        Panel(Modifier.fillMaxWidth()) {
                            Column {
                                audit.take(6).forEachIndexed { i, a ->
                                    ListRow(a.str("action"), subtitle = "${a.str("target").ifBlank { a.str("targetType") }} · ${relative(a.str("at"))}", mono = true)
                                    if (i < minOf(audit.size, 6) - 1) Hairline(Modifier.padding(horizontal = 14.dp))
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Kpi(label: String, value: String, note: String, modifier: Modifier) {
    Panel(modifier.fillMaxHeight()) {
        Column(Modifier.padding(16.dp)) {
            Text(label, style = T.caption, color = C.subtle)
            Text(value, style = T.metric, color = C.text, modifier = Modifier.padding(top = 4.dp))
            Text(note, style = T.small, color = C.muted, modifier = Modifier.padding(top = 4.dp))
        }
    }
}
