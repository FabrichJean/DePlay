import type { ActivityLog, Prisma } from '@prisma/client'
import type { H3Event } from 'h3'

// Filtres de la page Activité et de l'export (mêmes paramètres)
export function activityWhere(event: H3Event, hideNoise = true): Prisma.ActivityLogWhereInput {
  const q = queryText(event, 'q', 100)
  const where: Prisma.ActivityLogWhereInput = {}
  const userId = queryText(event, 'userId', 64)
  const kind = queryText(event, 'kind', 20)
  const action = queryText(event, 'action', 60)
  const ip = queryText(event, 'ip', 64)
  const status = queryText(event, 'status', 3)
  const targetType = queryText(event, 'targetType', 30)
  const targetId = queryText(event, 'targetId', 64)
  const from = new Date(queryText(event, 'from', 30))
  const to = new Date(queryText(event, 'to', 30))
  if (userId) where.userId = userId
  if (kind) where.kind = kind
  if (action) where.action = { startsWith: action }
  if (ip) where.ip = ip
  if (targetType) where.targetType = targetType
  if (targetId) where.targetId = targetId
  // « 4 » = toute la famille 4xx, « 401 » = ce code seulement
  if (/^[1-5]$/.test(status)) where.status = { gte: Number(status) * 100, lt: Number(status) * 100 + 100 }
  else if (/^\d{3}$/.test(status)) where.status = Number(status)
  if (!Number.isNaN(from.getTime()) || !Number.isNaN(to.getTime())) {
    where.createdAt = { ...(Number.isNaN(from.getTime()) ? {} : { gte: from }), ...(Number.isNaN(to.getTime()) ? {} : { lte: to }) }
  }
  // Par défaut, le suivi automatique de la console (sondages toutes les 30 s) reste masqué ; « noise=1 » le montre
  if (hideNoise && queryText(event, 'noise', 1) !== '1') where.NOT = [{ path: { in: ['/api/cli/whoami', '/api/platform', '/api/announcements/pending'] }, kind: 'request' }]
  if (q) where.OR = [{ action: { contains: q } }, { path: { contains: q } }, { targetName: { contains: q } }, { targetId: { contains: q } }, { details: { contains: q } }, { ip: { contains: q } }, { userId: { contains: q } }]
  return where
}

export function activityView(row: ActivityLog, users: Map<string, { name: string, email: string }>) {
  let details: unknown = {}
  try { details = JSON.parse(row.details) } catch { details = {} }
  const user = users.get(row.userId)
  return {
    id: row.id,
    at: row.createdAt.toISOString(),
    userId: row.userId,
    user: row.userId ? (user ? `${user.name || user.email}${user.email && user.name ? ` <${user.email}>` : ''}` : row.userId) : 'Visitor',
    via: row.via,
    tokenName: row.tokenName,
    kind: row.kind,
    action: row.action,
    method: row.method,
    path: row.path,
    status: row.status,
    durationMs: row.durationMs,
    targetType: row.targetType,
    targetId: row.targetId,
    target: row.targetName,
    details,
    ip: row.ip,
    userAgent: row.userAgent,
  }
}
