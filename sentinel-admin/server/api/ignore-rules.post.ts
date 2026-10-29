export default defineEventHandler(async (event) => {
  const session = requireSession(event)
  const body = await readBody<{ kind?: string, subject?: string }>(event)
  const kind = String(body?.kind || '').trim().slice(0, 60)
  if (!kind) throw createError({ statusCode: 400, statusMessage: 'kind is required' })
  const subject = String(body?.subject || '').trim().slice(0, 200)
  const already = await prisma.ignoreRule.findFirst({ where: { kind, subject } })
  if (already) return { ok: true, item: already }
  const row = await prisma.ignoreRule.create({ data: { kind, subject, createdBy: session.name } })
  await prisma.adminAction.create({ data: { by: session.name, action: 'ignore-rule-add', target: row.id, detail: `${kind} · ${subject || 'any subject'}` } })
  return { ok: true, item: row }
})
