import { loadIgnoreRules, saveIgnoreRules } from '../../../../worker/security-events.mjs'

// Traite une détection : vue, résolue, ignorée (ce type de constat, pour ce sujet, ne sera plus signalé) ou rouverte
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = idParam(event)
  const body = await adminBody(event)
  const status = oneOf(body.status, 'status', ['open', 'acknowledged', 'resolved', 'ignored'] as const)
  const note = body.note === undefined ? undefined : text(body.note, 'note', { max: 500 })
  const row = await prisma.securityEvent.findUnique({ where: { id } })
  if (!row) throw createError({ statusCode: 404, statusMessage: 'This detection does not exist.' })

  const updated = await prisma.securityEvent.update({
    where: { id },
    data: { status, handledBy: status === 'open' ? '' : admin.name, handledAt: status === 'open' ? null : new Date(), ...(note !== undefined ? { note } : {}) },
  })
  if (status === 'ignored') {
    const rules = await loadIgnoreRules(prisma)
    if (!rules.some((rule: { kind: string, subject?: string }) => rule.kind === row.kind && (rule.subject ?? '') === row.subject)) {
      await saveIgnoreRules(prisma, [...rules, { kind: row.kind, subject: row.subject, by: admin.name, at: new Date().toISOString() }], admin.userId)
    }
    // Les autres constats ouverts du même type et du même sujet sont ignorés avec lui
    await prisma.securityEvent.updateMany({ where: { kind: row.kind, subject: row.subject, status: { in: ['open', 'acknowledged'] } }, data: { status: 'ignored', handledBy: admin.name, handledAt: new Date() } })
  }
  await audit(event, { action: `security.${status}`, targetType: 'security-event', targetId: id, targetName: row.title, details: { kind: row.kind, severity: row.severity, subject: row.subject } })
  return { id: updated.id, status: updated.status }
})
