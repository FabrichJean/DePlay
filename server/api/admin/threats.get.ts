import { RANK } from '../../../worker/security-events.mjs'

// Détections de sécurité : liste filtrée, chiffres des dernières 24 heures, adresses les plus actives, état de la sentinelle et bilan de durcissement
const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'] as const
const STATUSES = ['open', 'acknowledged', 'resolved', 'ignored'] as const

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { page, pageSize, skip } = pageOf(event, 40)
  const severity = queryChoice(event, 'severity', ['all', 'serious', ...SEVERITIES] as const, 'all')
  const status = queryChoice(event, 'status', ['all', 'active', ...STATUSES] as const, 'active')
  const source = queryChoice(event, 'source', ['all', 'host', 'web', 'app', 'content', 'container'] as const, 'all')
  const q = queryText(event, 'q', 100)

  const where: Record<string, unknown> = {}
  if (severity === 'serious') where.severity = { in: ['critical', 'high'] }
  else if (severity !== 'all') where.severity = severity
  if (status === 'active') where.status = { in: ['open', 'acknowledged'] }
  else if (status !== 'all') where.status = status
  if (source !== 'all') where.source = source
  if (q) where.OR = [{ title: { contains: q } }, { subject: { contains: q } }, { kind: { contains: q } }, { detail: { contains: q } }]

  const day = new Date(Date.now() - 24 * 3_600_000)
  const [rows, total, openRows, recent, sentinel, alertState] = await Promise.all([
    prisma.securityEvent.findMany({ where, orderBy: [{ lastSeenAt: 'desc' }], skip, take: pageSize }),
    prisma.securityEvent.count({ where }),
    prisma.securityEvent.groupBy({ by: ['severity'], where: { status: { in: ['open', 'acknowledged'] } }, _count: { _all: true } }),
    prisma.securityEvent.findMany({ where: { lastSeenAt: { gte: day } }, select: { severity: true, subject: true, source: true, kind: true, count: true, lastSeenAt: true }, take: 3000 }),
    readSentinel(),
    Promise.resolve({ email: Boolean(process.env.DEPLAY_ALERT_EMAIL) && Boolean(process.env.DEPLAY_SMTP_URL), webhook: Boolean(process.env.DEPLAY_ALERT_WEBHOOK) }),
  ])

  const counts: Record<string, number> = Object.fromEntries(SEVERITIES.map((name) => [name, 0]))
  for (const row of openRows) counts[row.severity] = row._count._all

  // Courbe des 24 dernières heures : constats actifs par heure et par gravité
  const hours = Array.from({ length: 24 }, (_, i) => {
    const start = new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000 - (23 - i) * 3_600_000)
    return { hour: start.toISOString(), critical: 0, high: 0, medium: 0, low: 0 }
  })
  const top = new Map<string, { subject: string, events: number, worst: string, kinds: Set<string> }>()
  for (const row of recent) {
    const slot = hours[23 - Math.floor((Date.now() - row.lastSeenAt.getTime()) / 3_600_000)]
    if (slot && row.severity in slot) (slot as Record<string, number>)[row.severity]++
    // Les adresses les plus actives : la source est une adresse IP (SSH et web)
    if ((row.source === 'host' || row.source === 'web') && /^[0-9a-f:.]+$/i.test(row.subject) && /[.:]/.test(row.subject)) {
      const entry = top.get(row.subject) ?? { subject: row.subject, events: 0, worst: 'info', kinds: new Set<string>() }
      entry.events += row.count
      if ((RANK as Record<string, number>)[row.severity] > (RANK as Record<string, number>)[entry.worst]) entry.worst = row.severity
      entry.kinds.add(row.kind)
      top.set(row.subject, entry)
    }
  }

  const age = sentinel.heartbeat ? Date.now() - Date.parse(sentinel.heartbeat.at) : null
  const posture = sentinel.posture
  return {
    page, pageSize, total,
    counts,
    items: rows.map((row) => ({
      id: row.id, source: row.source, kind: row.kind, severity: row.severity, title: row.title, detail: row.detail, subject: row.subject,
      status: row.status, count: row.count, firstSeenAt: row.firstSeenAt.toISOString(), lastSeenAt: row.lastSeenAt.toISOString(),
      notified: Boolean(row.notifiedAt), handledBy: row.handledBy, handledAt: row.handledAt?.toISOString() ?? null, note: row.note,
      data: (() => { try { return JSON.parse(row.data) } catch { return {} } })(),
    })),
    hours,
    top: [...top.values()].sort((a, b) => b.events - a.events).slice(0, 8).map((entry) => ({ ...entry, kinds: [...entry.kinds].slice(0, 4) })),
    sentinel: {
      installed: sentinel.present,
      alive: age !== null && age < 3 * 60_000,
      lastSeen: sentinel.heartbeat?.at ?? null,
      startedAt: sentinel.heartbeat?.startedAt ?? null,
      version: sentinel.heartbeat?.version ?? null,
      host: sentinel.heartbeat?.host ?? null,
      counters: sentinel.heartbeat?.counters ?? null,
      failing: Object.entries(sentinel.heartbeat?.collectors ?? {}).filter(([, value]) => value.error).map(([name, value]) => `${name}: ${value.error}`),
    },
    posture: posture ? { at: posture.at, checks: posture.checks, failing: posture.checks.filter((check) => check.status === 'fail').length, warnings: posture.checks.filter((check) => check.status === 'warn').length } : null,
    alerts: { ...alertState, any: alertState.email || alertState.webhook },
  }
})
