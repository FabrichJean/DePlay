// Traite plusieurs détections d'un coup (ex. tout marquer comme vu). L'« ignorance » durable se décide une détection à la fois.
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const body = await adminBody(event)
  const status = oneOf(body.status, 'status', ['acknowledged', 'resolved'] as const)
  const ids = Array.isArray(body.ids) ? body.ids.filter((id): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id)).slice(0, 200) : []
  if (!ids.length) throw createError({ statusCode: 400, statusMessage: 'Choose at least one detection.' })
  const result = await prisma.securityEvent.updateMany({ where: { id: { in: ids }, status: { in: ['open', 'acknowledged'] } }, data: { status, handledBy: admin.name, handledAt: new Date() } })
  await audit(event, { action: `security.bulk-${status}`, targetType: 'security-event', targetName: `${result.count} detections`, details: { count: result.count } })
  return { updated: result.count }
})
