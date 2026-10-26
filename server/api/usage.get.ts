import type { UsageProject, UsageResponse } from '../../types/usage'

const DAY_MS = 24 * 60 * 60 * 1000
const WINDOW_DAYS = 14

// Consommation du compte connecté, projet par projet : stockage sur le quota, trafic et déploiements des 14 derniers jours
export default defineEventHandler(async (event): Promise<UsageResponse> => {
  const userId = currentUserId(event)
  const lim = await limitsFor(userId)

  const rows = await prisma.project.findMany({ where: { ownerId: userId }, orderBy: { createdAt: 'asc' } })
  const activity = await projectActivity(rows.map((row) => ({ id: row.id, name: row.name })))

  const since = new Date((Math.floor(Date.now() / DAY_MS) - (WINDOW_DAYS - 1)) * DAY_MS)
  const recent = await prisma.deployment.findMany({
    where: { projectId: { in: rows.map((row) => row.id) }, createdAt: { gte: since } },
    select: { projectId: true },
  })
  const deploymentsOf = new Map<string, number>()
  for (const item of recent) if (item.projectId) deploymentsOf.set(item.projectId, (deploymentsOf.get(item.projectId) ?? 0) + 1)

  const projects: UsageProject[] = rows.map((row) => {
    const traffic = activity.get(row.id)
    return {
      id: row.id,
      name: row.name,
      type: row.type === 'webservice' ? 'webservice' : row.type === 'shell' ? 'shell' : row.type === 'bucket' ? 'bucket' : 'website',
      storageBytes: row.sourceBytes + row.outputBytes,
      visits: traffic?.visits ?? 0,
      requests: traffic?.requests ?? 0,
      errors: traffic?.errors ?? 0,
      bytes: traffic?.bytes ?? 0,
      deployments: deploymentsOf.get(row.id) ?? 0,
      daily: traffic?.dailyVisits ?? [],
    }
  })

  const usedBytes = projects.reduce((sum, project) => sum + project.storageBytes, 0)
  const byType = (['website', 'webservice', 'shell', 'bucket'] as const).map((type) => {
    const group = projects.filter((project) => project.type === type)
    return { type, bytes: group.reduce((sum, project) => sum + project.storageBytes, 0), count: group.length }
  })

  return {
    storage: {
      usedBytes,
      quotaBytes: lim.storageQuotaBytes,
      percent: lim.storageQuotaBytes ? Math.min(100, Math.round((usedBytes / lim.storageQuotaBytes) * 100)) : 0,
      byType,
    },
    projects,
  }
})
