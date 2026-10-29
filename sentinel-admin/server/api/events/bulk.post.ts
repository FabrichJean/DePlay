const STATUSES = new Set(['open', 'acknowledged', 'resolved', 'ignored'])

export default defineEventHandler(async (event) => {
  const session = requireSession(event)
  const body = await readBody<{ ids?: string[], status?: string }>(event)
  const ids = Array.isArray(body?.ids) ? body.ids.filter((id) => typeof id === 'string').slice(0, 500) : []
  const status = String(body?.status || '')
  if (!ids.length || !STATUSES.has(status)) throw createError({ statusCode: 400, statusMessage: 'ids and a valid status are required' })

  await prisma.sentinelEvent.updateMany({ where: { id: { in: ids } }, data: { status, handledBy: session.name, handledAt: new Date() } })
  await prisma.adminAction.create({ data: { by: session.name, action: `bulk-${status}`, target: ids.join(','), detail: `${ids.length} events` } })
  return { ok: true, count: ids.length }
})
