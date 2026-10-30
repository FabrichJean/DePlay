package site.fabrich.ondeplay.data

import kotlinx.serialization.Serializable

// Réponses de l'API de Deplay (voir types/*.ts côté serveur). Tout a une valeur par défaut :
// un champ ajouté ou absent côté serveur ne doit jamais faire planter l'application.

@Serializable
data class StorageUse(val used: Long = 0, val quota: Long = 0)

@Serializable
data class Whoami(
    val userId: String = "",
    /** Ce jeton ouvre l'administration (jeton d'administration d'un compte administrateur) */
    val admin: Boolean = false,
    /** Le compte est administrateur, mais ce jeton n'a pas le droit d'administration */
    val adminEligible: Boolean = false,
    val expiresAt: String? = null,
    val token: String? = null,
    val shell: Boolean = false,
    val projects: Int = 0,
    val storage: StorageUse = StorageUse(),
)

@Serializable
data class ProjectStats(
    val deployments: Int = 0,
    val visits: String = "0",
    val requests: String = "0",
    val errors: String = "0",
)

@Serializable
data class Project(
    val id: String,
    val name: String = "",
    val url: String = "",
    val description: String = "",
    val status: String = "live",
    val suspendedReason: String = "",
    val thumbnailUrl: String? = null,
    val type: String = "website",
    val source: String = "git",
    val branch: String = "",
    val updatedAt: String = "",
    val updatedLabel: String = "",
    val stats: ProjectStats = ProjectStats(),
    val sizeBytes: Long = 0,
    val fileCount: Int = 0,
    val sparkline: List<Double> = emptyList(),
)

@Serializable
data class UsageItem(
    val label: String = "",
    val value: String = "",
    val percent: Double? = null,
)

@Serializable
data class Usage(
    val usedPercent: Double = 0.0,
    val period: String = "",
    val items: List<UsageItem> = emptyList(),
)

@Serializable
data class ProjectsResponse(
    val projects: List<Project> = emptyList(),
    val usage: Usage = Usage(),
)

@Serializable
data class DeploymentSummary(
    val id: String,
    val projectId: String? = null,
    val projectName: String = "",
    val status: String = "deployed",
    val branch: String = "",
    val url: String = "",
    val duration: String = "",
    val deployedLabel: String = "",
    val createdLabel: String = "",
)

@Serializable
data class DeploymentsResponse(val deployments: List<DeploymentSummary> = emptyList())

@Serializable
data class HistoryItem(
    val id: String,
    val status: String = "deployed",
    val createdAt: String = "",
    val deployedAt: String = "",
    val duration: String = "",
    val commit: String = "",
    val branch: String = "",
    val url: String = "",
    val trigger: String = "manual",
    val rollbackOf: String = "",
    val current: Boolean = false,
    val canRollback: Boolean = false,
)

@Serializable
data class HistoryResponse(val kept: Int = 0, val deployments: List<HistoryItem> = emptyList())

@Serializable
data class LogLine(val time: String = "", val message: String = "", val tone: String = "default")

@Serializable
data class BuildLogs(
    val deploymentId: String = "",
    val status: String = "",
    val createdAt: String = "",
    val lines: List<LogLine> = emptyList(),
)

@Serializable
data class RuntimeLogs(
    val available: Boolean = false,
    val state: String = "",
    val lines: List<String> = emptyList(),
)

@Serializable
data class LogsProject(val id: String = "", val name: String = "", val type: String = "")

@Serializable
data class LogsResponse(
    val project: LogsProject = LogsProject(),
    val build: BuildLogs? = null,
    val runtime: RuntimeLogs? = null,
)

@Serializable
data class RedeployResponse(val id: String = "", val projectId: String = "")

// ---------- /api/overview ----------

@Serializable
data class OverviewDay(
    val day: String = "",
    val visits: Long = 0,
    val requests: Long = 0,
    val errors: Long = 0,
    val deployed: Int = 0,
    val failed: Int = 0,
)

@Serializable
data class TopSite(val id: String = "", val name: String = "", val visits: Long = 0, val requests: Long = 0)

@Serializable
data class Traffic(
    val visits: Long = 0,
    val requests: Long = 0,
    val errors: Long = 0,
    val bytes: Long = 0,
    val top: List<TopSite> = emptyList(),
)

@Serializable
data class LatestDeployment(
    val id: String = "",
    val projectId: String = "",
    val status: String = "",
    val createdAt: String = "",
)

@Serializable
data class DeploymentsOverview(
    val deployed: Int = 0,
    val failed: Int = 0,
    val successPercent: Double? = null,
    val latest: List<LatestDeployment> = emptyList(),
)

@Serializable
data class HealthItem(
    val projectId: String = "",
    val name: String = "",
    val type: String = "website",
    val url: String = "",
    val state: String = "unknown",
    val downSince: String? = null,
    val lastLatencyMs: Long? = null,
    val lastError: String = "",
    val uptimePercent: Double? = null,
    val avgLatencyMs: Long? = null,
    // 24 heures, la plus ancienne d'abord : part d'échecs de l'heure (0 à 1), null sans vérification
    val bars: List<Double?> = emptyList(),
)

@Serializable
data class Health(
    val monitored: Int = 0,
    val up: Int = 0,
    val down: Int = 0,
    val unknown: Int = 0,
    val uptimePercent: Double? = null,
    val avgLatencyMs: Long? = null,
    val items: List<HealthItem> = emptyList(),
)

@Serializable
data class DomainProblem(
    val id: String = "",
    val projectId: String = "",
    val projectName: String = "",
    val domain: String = "",
    val status: String = "",
    val detail: String = "",
)

@Serializable
data class DomainExpiring(
    val id: String = "",
    val projectId: String = "",
    val projectName: String = "",
    val domain: String = "",
    val daysLeft: Int = 0,
)

@Serializable
data class Domains(
    val total: Int = 0,
    val active: Int = 0,
    val pending: Int = 0,
    val problems: List<DomainProblem> = emptyList(),
    val expiring: List<DomainExpiring> = emptyList(),
)

@Serializable
data class CronFailing(
    val id: String = "",
    val projectId: String = "",
    val projectName: String = "",
    val name: String = "",
    val failures: Int = 0,
)

@Serializable
data class Cron(
    val jobs: Int = 0,
    val enabled: Int = 0,
    val failing: List<CronFailing> = emptyList(),
)

@Serializable
data class Overview(
    val days: List<OverviewDay> = emptyList(),
    val traffic: Traffic = Traffic(),
    val deployments: DeploymentsOverview = DeploymentsOverview(),
    val health: Health = Health(),
    val domains: Domains = Domains(),
    val cron: Cron = Cron(),
)

// ---------- /api/app/info ----------

@Serializable
data class AppReleaseSummary(
    val version: String = "",
    val versionCode: Int = 0,
    val bytes: Long = 0L,
    val sha256: String = "",
    val notes: String = "",
    val publishedAt: String? = null,
)

@Serializable
data class AppInfo(
    val available: Boolean = false,
    val requireAccount: Boolean = false,
    val signedIn: Boolean = false,
    val linkMinutes: Int = 0,
    val release: AppReleaseSummary? = null,
)

// ---------- /api/platform ----------

@Serializable
data class Announcement(val level: String = "info", val text: String = "")

@Serializable
data class Paused(
    val builds: Boolean = false,
    val shells: Boolean = false,
    val uploads: Boolean = false,
    val message: String = "",
)

@Serializable
data class Suspended(val reason: String = "")

@Serializable
data class Platform(
    val announcement: Announcement? = null,
    val paused: Paused = Paused(),
    val suspended: Suspended? = null,
)

// ---------- /api/announcements/pending ----------

@Serializable
data class PublicAnnouncementLink(
    val url: String = "",
    val label: String = "",
    val newTab: Boolean = false,
)

@Serializable
data class PublicAnnouncementMedia(
    val id: String = "",
    val kind: String = "image",
    val alt: String = "",
    val url: String = "",
)

@Serializable
data class PublicAnnouncement(
    val id: String = "",
    val title: String = "",
    val body: String = "",
    val link: PublicAnnouncementLink? = null,
    val media: List<PublicAnnouncementMedia> = emptyList(),
)

@Serializable
data class PendingAnnouncementsResponse(
    val announcement: PublicAnnouncement? = null,
)
