const STATUSES = new Set(['open', 'acknowledged', 'resolved', 'ignored'])

export default defineEventHandler(async (event) => {
  const session = requireSession(event)
  const id = getRouterParam(event, 'id') || ''
  const body = await readBody<{ status?: string, note?: string }>(event)
  const status = String(body?.status || '')
  if (!STATUSES.has(status)) throw createError({ statusCode: 400, statusMessage: 'Invalid status' })

  const existing = await prisma.sentinelEvent.findUnique({ where: { id } })
  if (!existing) throw createError({ statusCode: 404, statusMessage: 'Not found' })

  const row = await prisma.sentinelEvent.update({
    where: { id },
    data: { status, handledBy: session.name, handledAt: new Date(), note: typeof body?.note === 'string' ? body.note.slice(0, 500) : existing.note },
  })
  await prisma.adminAction.create({ data: { by: session.name, action: status === 'ignored' ? 'ignore' : status === 'resolved' ? 'resolve' : status === 'acknowledged' ? 'acknowledge' : 'reopen', target: id, detail: `${existing.kind} · ${existing.subject}` } })

  if (status === 'ignored') {
    const already = await prisma.ignoreRule.findFirst({ where: { kind: existing.kind, subject: existing.subject } })
    if (!already) await prisma.ignoreRule.create({ data: { kind: existing.kind, subject: existing.subject, createdBy: session.name } })
  }

  return { ok: true, item: row }
})
