package site.fabrich.ondeplay.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Inventory2
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import site.fabrich.ondeplay.data.DeploymentSummary
import site.fabrich.ondeplay.data.Project
import site.fabrich.ondeplay.ui.components.IconTile
import site.fabrich.ondeplay.ui.components.Panel
import site.fabrich.ondeplay.ui.components.PulseDot
import site.fabrich.ondeplay.ui.components.ProjectAvatar
import site.fabrich.ondeplay.ui.components.Sparkline
import site.fabrich.ondeplay.ui.components.statusStyle
import site.fabrich.ondeplay.ui.host
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.T

fun typeLabel(type: String) = when (type) {
    "webservice" -> "Web service"
    "shell" -> "Shell"
    "bucket" -> "Bucket"
    else -> "Website"
}

fun typeIcon(type: String): ImageVector = when (type) {
    "webservice" -> Icons.Rounded.Bolt
    "shell" -> Icons.Rounded.Terminal
    "bucket" -> Icons.Rounded.Inventory2
    else -> Icons.Rounded.Language
}

@Composable
fun ProjectRow(project: Project, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val style = statusStyle(project.status)
    Panel(modifier.fillMaxWidth(), onClick = onClick) {
        Row(Modifier.padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            ProjectAvatar(project)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(project.name, style = T.bodySemi, color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    PulseDot(style.color, style.pulsing, size = 6.dp, modifier = Modifier.size(16.dp))
                }
                Text(
                    if (project.url.isNotBlank()) host(project.url) else typeLabel(project.type),
                    style = T.monoSmall, color = C.muted, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
                Text(
                    listOf(style.label, project.updatedLabel).filter { it.isNotBlank() }.joinToString(" · "),
                    style = T.small, color = if (project.status == "live") C.subtle else style.color.copy(alpha = 0.85f), maxLines = 1,
                )
            }
            Spacer(Modifier.width(10.dp))
            if (project.type == "website" || project.type == "webservice") {
                Column(horizontalAlignment = Alignment.End) {
                    Sparkline(project.sparkline, C.primary, Modifier.size(width = 62.dp, height = 28.dp))
                    Text(project.stats.visits, style = T.monoSmall, color = C.muted)
                }
            } else {
                Icon(Icons.Rounded.ChevronRight, null, tint = C.subtle)
            }
        }
    }
}

@Composable
fun DeploymentRow(deployment: DeploymentSummary, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val style = statusStyle(deployment.status)
    val icon = when (deployment.status) { "failed" -> Icons.Rounded.Close; "building" -> Icons.Rounded.Sync; else -> Icons.Rounded.Check }
    Panel(modifier.fillMaxWidth(), onClick = onClick) {
        Row(Modifier.padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            IconTile(icon, style.color, size = 38.dp)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(deployment.projectName, style = T.bodyMedium, color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    listOf(deployment.branch.takeIf { it.isNotBlank() }, deployment.duration.takeIf { it.isNotBlank() && deployment.status != "building" }).filterNotNull().joinToString(" · ").ifBlank { style.label },
                    style = T.monoSmall, color = C.muted, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
            }
            Spacer(Modifier.width(10.dp))
            Column(horizontalAlignment = Alignment.End) {
                Text(style.label, style = T.label, color = style.color)
                Text(deployment.createdLabel, style = T.small, color = C.subtle)
            }
        }
    }
}
