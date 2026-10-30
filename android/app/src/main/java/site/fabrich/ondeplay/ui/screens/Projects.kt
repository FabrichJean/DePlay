package site.fabrich.ondeplay.ui.screens

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.RocketLaunch
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SearchOff
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import site.fabrich.ondeplay.state.AppViewModel
import site.fabrich.ondeplay.ui.components.EmptyState
import site.fabrich.ondeplay.ui.components.ErrorBanner
import site.fabrich.ondeplay.ui.components.FilterChip
import site.fabrich.ondeplay.ui.components.PrimaryButton
import site.fabrich.ondeplay.ui.components.ScreenList
import site.fabrich.ondeplay.ui.components.Skeleton
import site.fabrich.ondeplay.ui.components.pressable
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.Shapes
import site.fabrich.ondeplay.ui.theme.T

private val filters = listOf("all" to "All", "website" to "Websites", "webservice" to "Services", "shell" to "Shells", "bucket" to "Buckets")

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ProjectsScreen(vm: AppViewModel, onOpenProject: (String) -> Unit, onCreateProject: () -> Unit) {
    val res by vm.projects.state.collectAsStateWithLifecycle()
    var query by rememberSaveable { mutableStateOf("") }
    var filter by rememberSaveable { mutableStateOf("all") }

    val all = res.data?.projects.orEmpty()
    val visible = all.filter { p ->
        (filter == "all" || p.type == filter) &&
            (query.isBlank() || p.name.contains(query, ignoreCase = true) || p.url.contains(query, ignoreCase = true))
    }

    ScreenList(
        title = "Projects",
        subtitle = if (res.data != null) "${all.size} in your workspace" else null,
        refreshing = res.refreshing,
        onRefresh = { vm.projects.refresh() },
    ) {
        item(key = "create-project") {
            PrimaryButton("New project", onCreateProject, Modifier.fillMaxWidth(), icon = Icons.Rounded.RocketLaunch)
        }
        when {
            res.data == null && res.error != null -> item(key = "error") { ErrorBanner(res.error ?: "", onRetry = { vm.projects.refresh() }) }
            res.data == null -> items(5, key = { "sk-$it" }) { Skeleton(Modifier.fillMaxWidth().height(76.dp), Shapes.card) }
            all.isEmpty() -> item(key = "empty") {
                EmptyState(Icons.Rounded.RocketLaunch, "No projects yet", "Deploy a site from the Deplay dashboard or the CLI and it shows up here.")
            }
            else -> {
                item(key = "search") { SearchField(query, { query = it }, "Search projects") }
                val present = filters.filter { (key, _) -> key == "all" || all.any { it.type == key } }
                if (present.size > 2) {
                    item(key = "filters") {
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(present.size) { i ->
                                val (key, label) = present[i]
                                FilterChip(label, filter == key, { filter = key }, count = if (key == "all") all.size else all.count { it.type == key })
                            }
                        }
                    }
                }
                if (visible.isEmpty()) {
                    item(key = "none") { EmptyState(Icons.Rounded.SearchOff, "No match", "Nothing matches “$query”. Try another name.") }
                } else {
                    items(visible.size, key = { visible[it].id }) { i ->
                        ProjectRow(visible[i], onClick = { onOpenProject(visible[i].id) }, modifier = Modifier.animateItem())
                    }
                }
            }
        }
    }
}

@Composable
fun SearchField(value: String, onChange: (String) -> Unit, placeholder: String, modifier: Modifier = Modifier) {
    BasicTextField(
        value = value,
        onValueChange = onChange,
        singleLine = true,
        textStyle = T.body.copy(color = C.text),
        cursorBrush = SolidColor(C.primary),
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
        modifier = modifier.fillMaxWidth(),
        decorationBox = { inner ->
            Row(
                Modifier.fillMaxWidth().height(48.dp).clip(Shapes.tile).background(C.surface, Shapes.tile).border(1.dp, C.border, Shapes.tile).padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Rounded.Search, null, Modifier.size(20.dp), tint = C.muted)
                Spacer(Modifier.width(10.dp))
                Box(Modifier.weight(1f)) {
                    if (value.isEmpty()) Text(placeholder, style = T.body, color = C.subtle)
                    inner()
                }
                if (value.isNotEmpty()) {
                    Icon(Icons.Rounded.Close, "Clear", Modifier.size(20.dp).pressable { onChange("") }, tint = C.muted)
                }
            }
        },
    )
}
