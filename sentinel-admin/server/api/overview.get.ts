// Tableau de bord : état des deux défenses (sentinelle, honeypot), constats ouverts, activité du honeypot, tendance
// du durcissement, adresses les plus actives tous azimuts (y compris le honeypot).
export default defineEventHandler(async () => {
  const [openBySeverity, lastDayEvents, honeypotToday, honeypotActive, honeypotTotal, recentSessions, postureHistory, actions] = await Promise.all([
    prisma.sentinelEvent.groupBy({ by: ['severity'], where: { status: { in: ['open', 'acknowledged'] } }, _count: { _all: true } }),
    prisma.sentinelEvent.count({ where: { lastSeenAt: { gte: new Date(Date.now() - 24 * 3_600_000) } } }),
    prisma.honeypotSession.count({ where: { startedAt: { gte: new Date(Date.now() - 24 * 3_600_000) } } }),
    prisma.honeypotSession.count({ where: { status: 'active' } }),
    prisma.honeypotSession.count(),
    prisma.honeypotSession.findMany({ orderBy: { startedAt: 'desc' }, take: 8 }),
    prisma.postureSnapshot.findMany({ orderBy: { at: 'desc' }, take: 60 }),
    prisma.adminAction.findMany({ orderBy: { at: 'desc' }, take: 15 }),
  ])

  const counts: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 }
  for (const row of openBySeverity) counts[row.severity] = row._count._all

  const sentinelHb = readSentinelHeartbeat()
  const honeypotHb = readHoneypotHeartbeat()
  const posture = readPosture()

  return {
    counts,
    lastDayEvents,
    honeypot: {
      last24h: honeypotToday, active: honeypotActive, total: honeypotTotal,
      recent: recentSessions.map((s) => ({ id: s.id, ip: s.ip, startedAt: s.startedAt.toISOString(), status: s.status, commandCount: s.commandCount, user: s.user })),
    },
    sentinel: {
      installed: Boolean(sentinelHb), alive: alive(sentinelHb?.at, 3 * 60_000), lastSeen: sentinelHb?.at ?? null,
      host: sentinelHb?.host ?? null, startedAt: sentinelHb?.startedAt ?? null,
      failing: Object.entries(sentinelHb?.collectors ?? {}).filter(([, v]) => v.error).map(([name, v]) => `${name}: ${v.error}`),
    },
    honeypotService: {
      installed: Boolean(honeypotHb), alive: alive(honeypotHb?.at, 90_000), lastSeen: honeypotHb?.at ?? null,
      startedAt: honeypotHb?.startedAt ?? null, activeNow: honeypotHb?.active ?? 0, counters: honeypotHb?.counters ?? null,
    },
    posture: posture ? { at: posture.at, failing: posture.checks.filter((c) => c.status === 'fail').length, warnings: posture.checks.filter((c) => c.status === 'warn').length, ok: posture.checks.filter((c) => c.status === 'ok').length } : null,
    postureHistory: postureHistory.reverse().map((p) => ({ at: p.at.toISOString(), ok: p.ok, warn: p.warn, fail: p.fail })),
    recentActions: actions.map((a) => ({ id: a.id, at: a.at.toISOString(), by: a.by, action: a.action, target: a.target, detail: a.detail })),
  }
})
