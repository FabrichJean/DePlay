import type { OverviewDay, OverviewHealthItem, OverviewResponse } from '../../types/overview'

const HOUR_MS = 60 * 60_000
const DAY_MS = 24 * HOUR_MS
const DAYS = 14
// Un certificat se renouvelle tout seul à 30 jours de la fin : en dessous de 14, le renouvellement a échoué
const EXPIRY_WARNING_DAYS = 14

// Ce que la page d'accueil affiche en plus des projets, déploiements et services : trafic, déploiements par jour,
// disponibilité, domaines, tâches planifiées, quotas. Tout est calculé pour le compte connecté, jamais pour un autre.
export default defineEventHandler(async (event): Promise<OverviewResponse> => {
  const userId = currentUserId(event)
  const lim = await limitsFor(userId)

  const projects = await prisma.project.findMany({
    where: { ownerId: userId },
    select: { id: true, name: true, type: true, status: true, url: true },
  })
  const ids = projects.map((project) => project.id)
  const nameOf = new Map(projects.map((project) => [project.id, project.name]))

  const todayNumber = Math.floor(Date.now() / DAY_MS)
  const firstDay = new Date((todayNumber - (DAYS - 1)) * DAY_MS)
  const nowHour = Math.floor(Date.now() / HOUR_MS) * HOUR_MS

  const served = projects.filter((project) => project.type === 'website' || project.type === 'webservice')
  const monitored = served.filter((project) => project.status === 'live' && project.url)

  const [recent, latest, traffic, healthRows, hourRows, domains, jobs, pref] = await Promise.all([
    prisma.deployment.findMany({
      where: { projectId: { in: ids }, createdAt: { gte: firstDay } },
      select: { status: true, createdAt: true },
    }),
    prisma.deployment.findMany({
      where: { projectId: { in: ids } },
      orderBy: { createdAt: 'desc' },
      distinct: ['projectId'],
      select: { id: true, projectId: true, status: true, createdAt: true },
    }),
    Promise.all(served.map((project) => siteTraffic(project.name))),
    prisma.projectHealth.findMany({ where: { projectId: { in: monitored.map((project) => project.id) } } }),
    prisma.healthHour.findMany({ where: { projectId: { in: monitored.map((project) => project.id) }, hour: { gte: BigInt(nowHour - 23 * HOUR_MS) } } }),
    prisma.customDomain.findMany({ where: { projectId: { in: ids } }, orderBy: { createdAt: 'asc' } }),
    prisma.cronJob.findMany({ where: { projectId: { in: ids } }, orderBy: { createdAt: 'asc' } }),
    prisma.notificationPref.findUnique({ where: { userId } }),
  ])

  // 14 jours UTC, du plus ancien au plus récent ; les tableaux du trafic suivent le même ordre
  const days: OverviewDay[] = Array.from({ length: DAYS }, (_, index) => ({
    day: new Date((todayNumber - (DAYS - 1 - index)) * DAY_MS).toISOString().slice(0, 10),
    visits: 0,
    requests: 0,
    errors: 0,
    deployed: 0,
    failed: 0,
  }))
  const dayIndex = new Map(days.map((entry, index) => [entry.day, index]))

  let visits = 0
  let requests = 0
  let errors = 0
  let bytes = 0
  const top = served.map((project, index) => ({ id: project.id, name: project.name, visits: traffic[index].visits, requests: traffic[index].requests }))
  traffic.forEach((entry) => {
    visits += entry.visits
    requests += entry.requests
    errors += entry.errors
    bytes += entry.bytes
    entry.dailyVisits.forEach((value, index) => { if (days[index]) days[index].visits += value })
    entry.daily.forEach((value, index) => { if (days[index]) days[index].requests += value })
  })
  // Les 5xx ne sont comptées que sur l'ensemble de la fenêtre : pas de ventilation par jour, on ne l'invente pas

  let deployed = 0
  let failed = 0
  for (const row of recent) {
    const entry = days[dayIndex.get(row.createdAt.toISOString().slice(0, 10)) ?? -1]
    if (!entry) continue
    if (row.status === 'deployed') { entry.deployed++; deployed++ }
    else if (row.status === 'failed') { entry.failed++; failed++ }
  }

  // Disponibilité : une ligne par site ou service en ligne
  const healthOf = new Map(healthRows.map((row) => [row.projectId, row]))
  const hoursOf = new Map<string, Map<number, { checks: number, failures: number, totalMs: number }>>()
  for (const row of hourRows) {
    const map = hoursOf.get(row.projectId) ?? new Map()
    map.set(Number(row.hour), row)
    hoursOf.set(row.projectId, map)
  }
  let allChecks = 0
  let allFailures = 0
  let allMs = 0
  const items: OverviewHealthItem[] = monitored.map((project) => {
    const health = healthOf.get(project.id)
    const hours = hoursOf.get(project.id)
    const bars = Array.from({ length: 24 }, (_, index) => {
      const row = hours?.get(nowHour - (23 - index) * HOUR_MS)
      return row?.checks ? Math.round((row.failures / row.checks) * 1000) / 1000 : null
    })
    let checks = 0
    let failures = 0
    let totalMs = 0
    for (const row of hours?.values() ?? []) {
      checks += row.checks
      failures += row.failures
      totalMs += row.totalMs
    }
    allChecks += checks
    allFailures += failures
    allMs += totalMs
    const state = health?.state === 'up' || health?.state === 'down' ? health.state : 'unknown'
    return {
      projectId: project.id,
      name: project.name,
      type: project.type as 'website' | 'webservice',
      url: project.url,
      state,
      downSince: state === 'down' ? health?.downSince?.toISOString() ?? null : null,
      lastCheckAt: health?.lastCheckAt?.toISOString() ?? null,
      lastLatencyMs: health?.lastLatencyMs ?? null,
      lastError: health?.lastError ?? '',
      uptimePercent: checks ? Math.round(((checks - failures) / checks) * 10_000) / 100 : null,
      avgLatencyMs: checks ? Math.round(totalMs / checks) : null,
      bars,
    }
  })
  // Les sites en panne d'abord, puis par nom
  const stateOrder = { down: 0, unknown: 1, up: 2 }
  items.sort((a, b) => stateOrder[a.state] - stateOrder[b.state] || a.name.localeCompare(b.name))

  const soon = Date.now() + EXPIRY_WARNING_DAYS * DAY_MS
  const domainNeeds = (row: (typeof domains)[number]) => ({ id: row.id, projectId: row.projectId, projectName: nameOf.get(row.projectId) ?? '', domain: row.domain })

  const count = (type: string) => projects.filter((project) => project.type === type).length

  return {
    generatedAt: new Date().toISOString(),
    days,
    traffic: {
      visits,
      requests,
      errors,
      bytes,
      top: top.filter((entry) => entry.requests > 0).sort((a, b) => b.visits - a.visits || b.requests - a.requests).slice(0, 5),
    },
    deployments: {
      deployed,
      failed,
      successPercent: deployed + failed ? Math.round((deployed / (deployed + failed)) * 100) : null,
      latest: latest.filter((row) => row.projectId).map((row) => ({ id: row.id, projectId: row.projectId as string, status: row.status, createdAt: row.createdAt.toISOString() })),
    },
    health: {
      monitored: items.length,
      up: items.filter((item) => item.state === 'up').length,
      down: items.filter((item) => item.state === 'down').length,
      unknown: items.filter((item) => item.state === 'unknown').length,
      uptimePercent: allChecks ? Math.round(((allChecks - allFailures) / allChecks) * 10_000) / 100 : null,
      avgLatencyMs: allChecks ? Math.round(allMs / allChecks) : null,
      items,
    },
    domains: {
      total: domains.length,
      active: domains.filter((row) => row.status === 'active').length,
      pending: domains.filter((row) => row.status === 'pending' || row.status === 'issuing').length,
      problems: domains.filter((row) => row.status === 'error').map((row) => ({ ...domainNeeds(row), status: row.status, detail: row.detail })),
      expiring: domains
        .filter((row) => row.status === 'active' && row.certExpiresAt && row.certExpiresAt.getTime() < soon)
        .map((row) => ({ ...domainNeeds(row), daysLeft: Math.max(0, Math.floor(((row.certExpiresAt as Date).getTime() - Date.now()) / DAY_MS)) })),
    },
    cron: {
      jobs: jobs.length,
      enabled: jobs.filter((job) => job.enabled).length,
      failing: jobs
        .filter((job) => job.enabled && job.lastStatus === 'failed')
        .map((job) => ({ id: job.id, projectId: job.projectId, projectName: nameOf.get(job.projectId) ?? '', name: job.name, failures: job.failures, lastRunAt: job.lastRunAt?.toISOString() ?? null })),
    },
    notifications: {
      active: !!pref && (pref.emailEnabled || pref.webhookEnabled) && safeCount(pref.events) > 0,
    },
    quotas: {
      webServices: { used: count('webservice'), max: lim.maxWebServicesPerUser },
      shells: { used: count('shell'), max: lim.maxShellProjectsPerUser },
      buckets: { used: count('bucket'), max: lim.maxBucketsPerUser },
      domains: { used: domains.length, max: limits.maxCustomDomainsPerAccount },
    },
  }
})

// « events » est un tableau JSON de clés ; un contenu illisible compte comme aucun événement
function safeCount(json: string): number {
  try {
    const value = JSON.parse(json)
    return Array.isArray(value) ? value.length : 0
  } catch {
    return 0
  }
}
