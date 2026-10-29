package site.fabrich.ondeplay.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.History
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import site.fabrich.ondeplay.state.AppViewModel
import site.fabrich.ondeplay.ui.components.EmptyState
import site.fabrich.ondeplay.ui.components.ErrorBanner
import site.fabrich.ondeplay.ui.components.FilterChip
import site.fabrich.ondeplay.ui.components.ScreenList
import site.fabrich.ondeplay.ui.components.Skeleton
import site.fabrich.ondeplay.ui.theme.Shapes

private val filters = listOf("all" to "All", "deployed" to "Deployed", "building" to "Building", "failed" to "Failed")

@Composable
fun DeploymentsScreen(vm: AppViewModel, onOpenProject: (String) -> Unit) {
    val res by vm.deployments.state.collectAsStateWithLifecycle()
    var filter by rememberSaveable { mutableStateOf("all") }

    val all = res.data?.deployments.orEmpty()
    val visible = all.filter { filter == "all" || it.status == filter }

    ScreenList(
        title = "Deployments",
        subtitle = if (res.data != null) "${all.size} recent builds" else null,
        refreshing = res.refreshing,
        onRefresh = { vm.deployments.refresh() },
    ) {
        when {
            res.data == null && res.error != null -> item(key = "error") { ErrorBanner(res.error ?: "", onRetry = { vm.deployments.refresh() }) }
            res.data == null -> items(6, key = { "sk-$it" }) { Skeleton(Modifier.fillMaxWidth().height(64.dp), Shapes.card) }
            all.isEmpty() -> item(key = "empty") { EmptyState(Icons.Rounded.History, "No deployments yet", "Every build of every project is listed here.") }
            else -> {
                item(key = "filters") {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(filters.size) { i ->
                            val (key, label) = filters[i]
                            FilterChip(label, filter == key, { filter = key }, count = if (key == "all") all.size else all.count { it.status == key })
                        }
                    }
                }
                if (visible.isEmpty()) {
                    item(key = "none") { EmptyState(Icons.Rounded.History, "Nothing here", "No ${filter} deployments in the latest builds.") }
                } else {
                    items(visible.size, key = { visible[it].id }) { i ->
                        DeploymentRow(visible[i], onClick = { visible[i].projectId?.let(onOpenProject) }, modifier = Modifier.animateItem())
                    }
                }
            }
        }
    }
}
