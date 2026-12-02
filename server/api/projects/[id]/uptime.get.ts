// Disponibilité d'un site ou service sur les dernières 24 heures (vérifié toutes les minutes depuis le serveur)
const HOUR_MS = 60 * 60_000

export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  await assertAccess(project, userId, 'viewer')
  if (project.type !== 'website' && project.type !== 'webservice') throw createError({ statusCode: 400, statusMessage: 'Only websites and web services are monitored.' })

  const nowHour = Math.floor(Date.now() / HOUR_MS) * HOUR_MS
  const [health, hours] = await Promise.all([
    prisma.projectHealth.findUnique({ where: { projectId: project.id } }),
    prisma.healthHour.findMany({ where: { projectId: project.id, hour: { gte: BigInt(nowHour - 23 * HOUR_MS) } } }),
  ])
  const byHour = new Map(hours.map((row) => [Number(row.hour), row]))
  const bars = Array.from({ length: 24 }, (_, index) => {
    const hour = nowHour - (23 - index) * HOUR_MS
    const row = byHour.get(hour)
    return { hour: new Date(hour).toISOString(), checks: row?.checks ?? 0, failures: row?.failures ?? 0, avgMs: row?.checks ? Math.round(row.totalMs / row.checks) : null }
  })
  const checks = bars.reduce((sum, bar) => sum + bar.checks, 0)
  const failures = bars.reduce((sum, bar) => sum + bar.failures, 0)
  const totalMs = hours.reduce((sum, row) => sum + row.totalMs, 0)

  return {
    monitored: project.status === 'live',
    state: health?.state ?? 'unknown',
    lastCheckAt: health?.lastCheckAt?.toISOString() ?? null,
    lastStatus: health?.lastStatus ?? null,
    lastLatencyMs: health?.lastLatencyMs ?? null,
    lastError: health?.lastError ?? '',
    downSince: health?.state === 'down' ? health.downSince?.toISOString() ?? null : null,
    uptimePercent: checks ? Math.round(((checks - failures) / checks) * 10_000) / 100 : null,
    avgLatencyMs: checks ? Math.round(totalMs / checks) : null,
    checks,
    bars,
  }
})
