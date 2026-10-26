import { createHash } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import type { H3Event } from 'h3'

// Journal d'audit des actions d'administration. Chaque ligne contient l'empreinte de la précédente : modifier ou retirer une ligne
// casse la chaîne, ce que verifyAuditChain détecte. Le journal est écrit uniquement ici ; aucune route ne le modifie ni ne le vide.
export interface AuditEntry {
  action: string
  targetType?: string
  targetId?: string
  targetName?: string
  /** Paramètres et résultat de l'action. Jamais de secret (jeton, valeur de variable d'environnement). */
  details?: Record<string, unknown>
}

const MAX_DETAILS = 4000

export function entryHash(prevHash: string, row: { createdAt: Date, actorId: string, actorName: string, action: string, targetType: string, targetId: string, targetName: string, details: string, ip: string }): string {
  return createHash('sha256')
    .update(JSON.stringify([prevHash, row.createdAt.toISOString(), row.actorId, row.actorName, row.action, row.targetType, row.targetId, row.targetName, row.details, row.ip]))
    .digest('hex')
}

// Les écritures sont mises en file : deux actions simultanées ne doivent pas partir de la même empreinte précédente
let queue: Promise<unknown> = Promise.resolve()

export function clientIp(event: H3Event): string {
  const forwarded = getHeader(event, 'x-real-ip') ?? getHeader(event, 'x-forwarded-for')?.split(',')[0]
  return String(forwarded ?? event.node.req.socket.remoteAddress ?? '').trim().slice(0, 64)
}

export function audit(event: H3Event, entry: AuditEntry): Promise<void> {
  const actor = event.context.admin
  if (!actor) throw new Error('audit() must be called after requireAdmin()')
  const ip = clientIp(event)
  const details = JSON.stringify(entry.details ?? {}).slice(0, MAX_DETAILS)

  const task = queue.then(async () => {
    const last = await prisma.auditLog.findFirst({ orderBy: { id: 'desc' }, select: { hash: true } })
    const row = {
      createdAt: new Date(),
      actorId: actor.userId,
      actorName: actor.name,
      action: entry.action,
      targetType: entry.targetType ?? '',
      targetId: entry.targetId ?? '',
      targetName: entry.targetName ?? '',
      details,
      ip,
    }
    const prevHash = last?.hash ?? ''
    await prisma.auditLog.create({ data: { ...row, prevHash, hash: entryHash(prevHash, row) } })
  })
  // Une écriture ratée ne bloque pas les suivantes, mais l'action doit échouer bruyamment : pas d'action sans trace
  queue = task.catch(() => {})
  return task
}

export interface ChainReport {
  ok: boolean
  checked: number
  /** Identifiant de la première ligne qui ne correspond plus */
  brokenAt: number | null
  reason: string
}

export async function verifyAuditChain(): Promise<ChainReport> {
  let prev = ''
  let checked = 0
  let cursor = 0
  for (;;) {
    const rows = await prisma.auditLog.findMany({ where: { id: { gt: cursor } }, orderBy: { id: 'asc' }, take: 500 })
    if (!rows.length) break
    for (const row of rows) {
      if (row.prevHash !== prev) return { ok: false, checked, brokenAt: row.id, reason: 'A previous entry was removed or changed.' }
      if (entryHash(row.prevHash, row) !== row.hash) return { ok: false, checked, brokenAt: row.id, reason: 'This entry was modified.' }
      prev = row.hash
      checked++
      cursor = row.id
    }
  }
  return { ok: true, checked, brokenAt: null, reason: '' }
}

// Filtres de la page Audit et de l'export (mêmes paramètres)
export function auditWhere(event: H3Event): Prisma.AuditLogWhereInput {
  const q = queryText(event, 'q', 100)
  const action = queryText(event, 'action', 60)
  const actor = queryText(event, 'actor', 64)
  const targetType = queryText(event, 'targetType', 30)
  const targetId = queryText(event, 'targetId', 64)
  const from = new Date(queryText(event, 'from', 30))
  const to = new Date(queryText(event, 'to', 30))
  const where: Prisma.AuditLogWhereInput = {}
  if (action) where.action = { startsWith: action }
  if (actor) where.actorId = actor
  if (targetType) where.targetType = targetType
  if (targetId) where.targetId = targetId
  if (!Number.isNaN(from.getTime()) || !Number.isNaN(to.getTime())) {
    where.createdAt = { ...(Number.isNaN(from.getTime()) ? {} : { gte: from }), ...(Number.isNaN(to.getTime()) ? {} : { lte: to }) }
  }
  if (q) where.OR = [{ action: { contains: q } }, { targetName: { contains: q } }, { targetId: { contains: q } }, { actorName: { contains: q } }, { details: { contains: q } }]
  return where
}
