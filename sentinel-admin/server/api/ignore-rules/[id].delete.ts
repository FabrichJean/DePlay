export default defineEventHandler(async (event) => {
  const session = requireSession(event)
  const id = getRouterParam(event, 'id') || ''
  const row = await prisma.ignoreRule.findUnique({ where: { id } })
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  await prisma.ignoreRule.delete({ where: { id } })
  await prisma.adminAction.create({ data: { by: session.name, action: 'ignore-rule-remove', target: id, detail: `${row.kind} · ${row.subject || 'any subject'}` } })
  return { ok: true }
})
