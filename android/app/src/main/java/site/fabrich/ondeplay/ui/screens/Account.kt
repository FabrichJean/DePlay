package site.fabrich.ondeplay.ui.screens

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Dashboard
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import site.fabrich.ondeplay.BuildConfig
import site.fabrich.ondeplay.state.AppViewModel
import site.fabrich.ondeplay.ui.bytes
import site.fabrich.ondeplay.ui.components.IconTile
import site.fabrich.ondeplay.ui.components.Panel
import site.fabrich.ondeplay.ui.components.PulseDot
import site.fabrich.ondeplay.ui.components.ScreenList
import site.fabrich.ondeplay.ui.components.SectionHeader
import site.fabrich.ondeplay.ui.components.Hairline
import site.fabrich.ondeplay.ui.host
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.T

@Composable
fun AccountScreen(vm: AppViewModel, onOpenAdmin: (() -> Unit)? = null) {
    val account by vm.account.state.collectAsStateWithLifecycle()
    val projects by vm.projects.state.collectAsStateWithLifecycle()
    val uri = LocalUriHandler.current
    var confirm by remember { mutableStateOf(false) }
    val base = BuildConfig.BASE_URL

    ScreenList(
        title = "Account",
        subtitle = null,
        refreshing = account.refreshing,
        onRefresh = { vm.refreshAll(silent = false) },
    ) {
        item(key = "identity") {
            Panel(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(52.dp).background(C.brand, CircleShape), contentAlignment = Alignment.Center) {
                            Icon(Icons.Rounded.Key, null, Modifier.size(24.dp), tint = Color.White)
                        }
                        Spacer(Modifier.width(14.dp))
                        Column(Modifier.weight(1f)) {
                            Text(account.data?.token ?: "API token", style = T.heading, color = C.text, maxLines = 1)
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                PulseDot(C.ok, pulsing = false, size = 6.dp, modifier = Modifier.size(16.dp))
                                Text("Connected to ${host(base)}", style = T.small, color = C.muted, maxLines = 1)
                            }
                        }
                    }
                    val me = account.data
                    if (me != null) {
                        Spacer(Modifier.height(18.dp))
                        Hairline()
                        Spacer(Modifier.height(14.dp))
                        Row(Modifier.fillMaxWidth()) {
                            Stat("PROJECTS", me.projects.toString(), Modifier.weight(1f))
                            Stat("SHELL ACCESS", if (me.shell) "Allowed" else "Off", Modifier.weight(1f))
                        }
                    }
                }
            }
        }

        val storage = account.data?.storage
        if (storage != null && storage.quota > 0) {
            item(key = "storage") {
                Panel(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(18.dp)) {
                        Row(verticalAlignment = Alignment.Bottom) {
                            Text("Storage", style = T.bodySemi, color = C.text, modifier = Modifier.weight(1f))
                            Text(bytes(storage.used), style = T.monoMedium, color = C.text)
                            Text("  of ${bytes(storage.quota)}", style = T.monoSmall, color = C.muted)
                        }
                        Spacer(Modifier.height(12.dp))
                        Meter((storage.used.toFloat() / storage.quota).coerceIn(0f, 1f))
                    }
                }
            }
        }

        val usage = projects.data?.usage?.items.orEmpty()
        if (usage.isNotEmpty()) {
            item(key = "usage-h") { SectionHeader("Usage", Modifier) }
            item(key = "usage") {
                Panel(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(vertical = 6.dp)) {
                        usage.forEachIndexed { i, item ->
                            Column(Modifier.padding(horizontal = 18.dp, vertical = 12.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(item.label, style = T.body, color = C.text, modifier = Modifier.weight(1f))
                                    Text(item.value, style = T.monoMedium, color = C.text)
                                }
                                item.percent?.let { Spacer(Modifier.height(8.dp)); Meter((it / 100.0).toFloat().coerceIn(0f, 1f), height = 4) }
                            }
                            if (i < usage.lastIndex) Hairline(Modifier.padding(horizontal = 18.dp))
                        }
                    }
                }
            }
        }

        if (account.data?.admin == true && onOpenAdmin != null) {
            item(key = "admin-h") { SectionHeader("Administration") }
            item(key = "admin") {
                Panel(Modifier.fillMaxWidth(), onClick = onOpenAdmin) {
                    Row(Modifier.padding(horizontal = 18.dp, vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.Dashboard, null, Modifier.size(20.dp), tint = C.primary)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text("Admin center", style = T.bodyMedium, color = C.text)
                            Text("Users, projects, domains, security and platform settings", style = T.small, color = C.muted)
                        }
                        Icon(Icons.Rounded.OpenInNew, null, Modifier.size(18.dp), tint = C.subtle)
                    }
                }
            }
        }

        item(key = "links-h") { SectionHeader("Deplay on the web") }
        item(key = "links") {
            Panel(Modifier.fillMaxWidth()) {
                Column {
                    LinkRow(Icons.Rounded.Dashboard, "Open the dashboard", "Create projects, domains and environment variables") { uri.openUri(base) }
                    Hairline(Modifier.padding(start = 66.dp))
                    LinkRow(Icons.Rounded.Key, "Manage API tokens", "Create or revoke tokens in Settings") { uri.openUri("$base/settings") }
                    Hairline(Modifier.padding(start = 66.dp))
                    LinkRow(Icons.Rounded.Description, "Documentation", "Runtimes, guides and limits") { uri.openUri("https://deplay.fabrich.site/docs") }
                }
            }
        }

        item(key = "signout") {
            Panel(Modifier.fillMaxWidth(), onClick = { confirm = true }, borderColor = C.danger.copy(alpha = 0.25f)) {
                Row(Modifier.padding(horizontal = 18.dp, vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.AutoMirrored.Rounded.Logout, null, Modifier.size(20.dp), tint = C.danger)
                    Spacer(Modifier.width(12.dp))
                    Text("Sign out of this device", style = T.bodyMedium, color = C.danger)
                }
            }
        }
        item(key = "version") {
            Text(
                "Deplay for Android ${BuildConfig.VERSION_NAME}",
                style = T.small, color = C.subtle, modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                textAlign = androidx.compose.ui.text.style.TextAlign.Center,
            )
        }
    }

    if (confirm) {
        AlertDialog(
            onDismissRequest = { confirm = false },
            containerColor = C.surface,
            shape = RoundedCornerShape(20.dp),
            title = { Text("Sign out?", style = T.heading, color = C.text) },
            text = { Text("The token is removed from this phone. It stays valid until you revoke it in Settings → CLI tokens.", style = T.small, color = C.muted) },
            confirmButton = { TextButton({ confirm = false; vm.signOut() }) { Text("Sign out", style = T.bodySemi, color = C.danger) } },
            dismissButton = { TextButton({ confirm = false }) { Text("Cancel", style = T.bodyMedium, color = C.muted) } },
        )
    }
}

@Composable
private fun Stat(label: String, value: String, modifier: Modifier = Modifier) {
    Column(modifier) {
        Text(label, style = T.caption, color = C.subtle)
        Text(value, style = T.monoMedium.copy(fontSize = 16.sp), color = C.text, modifier = Modifier.padding(top = 2.dp))
    }
}

@Composable
fun Meter(fraction: Float, height: Int = 6) {
    val animated by animateFloatAsState(fraction, tween(800, easing = FastOutSlowInEasing), label = "meter")
    val color = if (fraction > 0.9f) C.danger else if (fraction > 0.75f) C.warn else null
    Box(Modifier.fillMaxWidth().height(height.dp).background(C.border, RoundedCornerShape(50))) {
        Box(
            Modifier.fillMaxWidth(animated.coerceAtLeast(0.015f)).height(height.dp)
                .background(color?.let { androidx.compose.ui.graphics.SolidColor(it) } ?: C.brand, RoundedCornerShape(50)),
        )
    }
}

@Composable
fun AdminScreen(vm: AppViewModel, onBack: () -> Unit) {
    val account by vm.account.state.collectAsStateWithLifecycle()
    val uri = LocalUriHandler.current
    val base = BuildConfig.BASE_URL
    ScreenList(
        title = "Administration",
        subtitle = if (account.data?.admin == true) "Platform management" else "Admin access required",
        refreshing = account.refreshing,
        onRefresh = { vm.refreshAll(silent = false) },
    ) {
        if (account.data?.admin != true) {
            item(key = "forbidden") {
                Panel(Modifier.fillMaxWidth(), borderColor = C.warn.copy(alpha = 0.25f), color = C.warn.copy(alpha = 0.05f)) {
                    Column(Modifier.padding(18.dp)) {
                        Text("This token is not an admin token.", style = T.bodySemi, color = C.text)
                        Spacer(Modifier.height(8.dp))
                        Text("Generate an administrator token in the Deplay dashboard to access platform management actions.", style = T.small, color = C.muted)
                    }
                }
            }
        } else {
            val sections = listOf(
                "Overview" to "/admin",
                "Users" to "/admin/users",
                "Projects" to "/admin/projects",
                "Deployments" to "/admin/deployments",
                "Domains" to "/admin/domains",
                "Announcements" to "/admin/announcements",
                "Tokens" to "/admin/tokens",
                "Security" to "/admin/security",
                "System" to "/admin/system",
            )

            item(key = "admin-links") {
                Panel(Modifier.fillMaxWidth()) {
                    Column {
                        sections.forEachIndexed { index, (label, path) ->
                            LinkRow(
                                when (label) {
                                    "Overview" -> Icons.Rounded.Dashboard
                                    "Users" -> Icons.Rounded.Key
                                    "Projects" -> Icons.Rounded.Dashboard
                                    "Deployments" -> Icons.Rounded.Description
                                    "Domains" -> Icons.Rounded.Dashboard
                                    "Announcements" -> Icons.Rounded.Description
                                    "Tokens" -> Icons.Rounded.Key
                                    "Security" -> Icons.Rounded.Terminal
                                    else -> Icons.Rounded.Dashboard
                                },
                                label,
                                when (label) {
                                    "Overview" -> "Platform health and live activity"
                                    "Users" -> "Accounts, permissions and sign-outs"
                                    "Projects" -> "Project lifecycle and access"
                                    "Deployments" -> "Build status and deployment history"
                                    "Domains" -> "DNS, certificates and custom domains"
                                    "Announcements" -> "Platform notices and release news"
                                    "Tokens" -> "CLI tokens and revocations"
                                    "Security" -> "Threats, audit and security posture"
                                    else -> "Platform configuration and health"
                                },
                            ) { uri.openUri("$base$path") }
                            if (index < sections.lastIndex) Hairline(Modifier.padding(start = 66.dp))
                        }
                    }
                }
            }
        }
        item(key = "back") {
            Panel(Modifier.fillMaxWidth(), onClick = onBack) {
                Row(Modifier.padding(horizontal = 18.dp, vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.AutoMirrored.Rounded.Logout, null, Modifier.size(20.dp), tint = C.primary)
                    Spacer(Modifier.width(12.dp))
                    Text("Back to account", style = T.bodyMedium, color = C.text)
                }
            }
        }
    }
}

@Composable
private fun LinkRow(icon: ImageVector, title: String, subtitle: String, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconTile(icon, C.primary, size = 38.dp)
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = T.bodyMedium, color = C.text)
            Text(subtitle, style = T.small, color = C.muted, maxLines = 1)
        }
        Icon(Icons.Rounded.OpenInNew, null, Modifier.size(18.dp), tint = C.subtle)
    }
}
