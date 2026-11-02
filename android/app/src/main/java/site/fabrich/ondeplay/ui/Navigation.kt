package site.fabrich.ondeplay.ui

import android.app.Application
import androidx.activity.compose.BackHandler
import androidx.compose.animation.Crossfade
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Dashboard
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.graphics.Color
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import site.fabrich.ondeplay.state.AppViewModel
import site.fabrich.ondeplay.state.LogsViewModel
import site.fabrich.ondeplay.state.ProjectViewModel
import site.fabrich.ondeplay.ui.components.pressable
import site.fabrich.ondeplay.ui.components.rememberTick
import site.fabrich.ondeplay.ui.screens.AccountScreen
import site.fabrich.ondeplay.ui.screens.admin.AdminAndroidScreen
import site.fabrich.ondeplay.ui.screens.admin.AdminAuditScreen
import site.fabrich.ondeplay.ui.screens.admin.AdminContainersScreen
import site.fabrich.ondeplay.ui.screens.admin.AdminControlsScreen
import site.fabrich.ondeplay.ui.screens.admin.AdminDeploymentsScreen
import site.fabrich.ondeplay.ui.screens.admin.AdminHomeScreen
import site.fabrich.ondeplay.ui.screens.admin.AdminProjectsScreen
import site.fabrich.ondeplay.ui.screens.admin.AdminThreatsScreen
import site.fabrich.ondeplay.ui.screens.admin.AdminUsersScreen
import site.fabrich.ondeplay.ui.screens.DeploymentsScreen
import site.fabrich.ondeplay.ui.screens.HomeScreen
import site.fabrich.ondeplay.ui.screens.LogsScreen
import site.fabrich.ondeplay.ui.screens.ProjectScreen
import site.fabrich.ondeplay.ui.screens.ProjectsScreen
import site.fabrich.ondeplay.ui.screens.manage.BucketScreen
import site.fabrich.ondeplay.ui.screens.manage.CreateProjectScreen
import site.fabrich.ondeplay.ui.screens.manage.CronScreen
import site.fabrich.ondeplay.ui.screens.manage.DeploySettingsScreen
import site.fabrich.ondeplay.ui.screens.manage.DomainsScreen
import site.fabrich.ondeplay.ui.screens.manage.NotificationsScreen
import site.fabrich.ondeplay.ui.screens.manage.UsageScreen
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.T

enum class Tab(val label: String, val icon: ImageVector) {
    Home("Home", Icons.Rounded.Dashboard),
    Projects("Projects", Icons.Rounded.Layers),
    Deploys("Deploys", Icons.Rounded.History),
    Account("Account", Icons.Rounded.Person),
}

@Composable
fun AppNav(vm: AppViewModel) {
    val nav = rememberNavController()
    val app = LocalContext.current.applicationContext as Application
    val slide = tween<androidx.compose.ui.unit.IntOffset>(320, easing = FastOutSlowInEasing)

    NavHost(
        navController = nav, startDestination = "tabs", modifier = Modifier.fillMaxSize().background(C.bg),
        enterTransition = { slideInHorizontally(slide) { it / 4 } + fadeIn(tween(260)) },
        exitTransition = { fadeOut(tween(180)) },
        popEnterTransition = { fadeIn(tween(260)) },
        popExitTransition = { slideOutHorizontally(slide) { it / 4 } + fadeOut(tween(200)) },
    ) {
        composable("tabs") {
            TabsHost(vm, onOpenProject = { nav.navigate("project/$it") }, onOpenCreateProject = { nav.navigate("create-project") }, onOpenAdmin = { nav.navigate("admin") }, onOpen = { nav.navigate(it) })
        }
        composable("create-project") {
            CreateProjectScreen(onBack = { nav.popBackStack() }, onCreated = { id -> nav.navigate("project/$id") { popUpTo("tabs") } })
        }
        composable("admin") { AdminHomeScreen(onBack = { nav.popBackStack() }, onOpen = { nav.navigate(it) }) }
        composable("admin/users") { AdminUsersScreen { nav.popBackStack() } }
        composable("admin/projects") { AdminProjectsScreen { nav.popBackStack() } }
        composable("admin/deployments") { AdminDeploymentsScreen { nav.popBackStack() } }
        composable("admin/containers") { AdminContainersScreen { nav.popBackStack() } }
        composable("admin/threats") { AdminThreatsScreen { nav.popBackStack() } }
        composable("admin/audit") { AdminAuditScreen { nav.popBackStack() } }
        composable("admin/controls") { AdminControlsScreen { nav.popBackStack() } }
        composable("admin/android") { AdminAndroidScreen { nav.popBackStack() } }
        composable("project/{id}") { entry ->
            val id = entry.arguments?.getString("id").orEmpty()
            val seed = vm.projects.state.value.data?.projects?.firstOrNull { it.id == id }
            val pvm: ProjectViewModel = viewModel(factory = viewModelFactory { initializer { ProjectViewModel(app, id, seed) } })
            ProjectScreen(
                pvm, onBack = { nav.popBackStack() }, onLogs = { nav.navigate("logs/$id") { launchSingleTop = true } },
                onManage = { nav.navigate("project/$id/$it") },
                onDeleted = { vm.projects.refresh(silent = true); vm.overview.refresh(silent = true); nav.popBackStack() },
            )
        }
        composable("project/{id}/domains") { entry -> DomainsScreen(entry.arguments?.getString("id").orEmpty(), onBack = { nav.popBackStack() }) }
        composable("project/{id}/cron") { entry -> CronScreen(entry.arguments?.getString("id").orEmpty(), onBack = { nav.popBackStack() }) }
        composable("project/{id}/deploy") { entry ->
            val id = entry.arguments?.getString("id").orEmpty()
            val p = vm.projects.state.value.data?.projects?.firstOrNull { it.id == id }
            DeploySettingsScreen(id, p?.source ?: "git", p?.type ?: "website", onBack = { nav.popBackStack() }, onDeployed = { vm.projects.refresh(silent = true); nav.navigate("logs/$id") })
        }
        composable("project/{id}/files") { entry ->
            val id = entry.arguments?.getString("id").orEmpty()
            val p = vm.projects.state.value.data?.projects?.firstOrNull { it.id == id }
            BucketScreen(id, p?.name ?: "Bucket", onBack = { nav.popBackStack() })
        }
        composable("usage") { UsageScreen(onBack = { nav.popBackStack() }) }
        composable("notifications") { NotificationsScreen(onBack = { nav.popBackStack() }) }
        composable("logs/{id}") { entry ->
            val id = entry.arguments?.getString("id").orEmpty()
            val lvm: LogsViewModel = viewModel(factory = viewModelFactory { initializer { LogsViewModel(app, id) } })
            LogsScreen(lvm, onBack = { nav.popBackStack() })
        }
    }
}

@Composable
private fun TabsHost(
    vm: AppViewModel,
    onOpenProject: (String) -> Unit,
    onOpenCreateProject: () -> Unit,
    onOpenAdmin: () -> Unit,
    onOpen: (String) -> Unit,
) {
    var tab by rememberSaveable { mutableStateOf(Tab.Home) }
    val holder = rememberSaveableStateHolder()
    BackHandler(enabled = tab != Tab.Home) { tab = Tab.Home }

    Column(Modifier.fillMaxSize().background(C.bg)) {
        Box(Modifier.weight(1f).fillMaxWidth()) {
            Crossfade(tab, animationSpec = tween(180), label = "tab") { current ->
                // Chaque onglet garde sa position de défilement et son filtre quand on revient dessus
                holder.SaveableStateProvider(current.name) {
                    when (current) {
                        Tab.Home -> HomeScreen(vm, onOpenProject, onSeeProjects = { tab = Tab.Projects }, onSeeDeploys = { tab = Tab.Deploys })
                        Tab.Projects -> ProjectsScreen(vm, onOpenProject, onOpenCreateProject)
                        Tab.Deploys -> DeploymentsScreen(vm, onOpenProject)
                        Tab.Account -> AccountScreen(vm, onOpenAdmin, onOpen)
                    }
                }
            }
        }
        TabBar(tab) { tab = it }
    }
}

@Composable
private fun TabBar(selected: Tab, onSelect: (Tab) -> Unit) {
    Column(Modifier.fillMaxWidth().background(C.bg)) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(C.border))
        Row(Modifier.fillMaxWidth().navigationBarsPadding().height(64.dp).padding(horizontal = 8.dp)) {
            Tab.entries.forEach { tab -> TabItem(tab, tab == selected, { onSelect(tab) }, Modifier.weight(1f)) }
        }
    }
}

@Composable
private fun TabItem(tab: Tab, selected: Boolean, onClick: () -> Unit, modifier: Modifier) {
    val tick = rememberTick()
    val tint by animateColorAsState(if (selected) C.primary else C.subtle, tween(180), label = "tabtint")
    val pill by animateColorAsState(if (selected) C.primary.copy(alpha = 0.14f) else Color(0x00000000), tween(180), label = "tabpill")
    Column(
        modifier.fillMaxSize().pressable { if (!selected) tick(); onClick() },
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
    ) {
        Box(Modifier.width(56.dp).height(30.dp).background(pill, RoundedCornerShape(50)), contentAlignment = Alignment.Center) {
            Icon(tab.icon, tab.label, Modifier.size(22.dp), tint = tint)
        }
        Text(tab.label, style = T.caption.copy(letterSpacing = 0.1.sp, fontSize = 11.sp), color = tint, modifier = Modifier.padding(top = 2.dp))
    }
}
