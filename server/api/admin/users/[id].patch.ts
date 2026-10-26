// Modifie ce que la plateforme sait d'un compte : note interne, restrictions, limites propres au compte
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const body = await adminBody(event)

  const data: Record<string, unknown> = {}
  if (body.note !== undefined) data.note = text(body.note, 'note', { max: 2000 })
  const shellDisabled = optionalBool(body.shellDisabled, 'shellDisabled')
  const linksDisabled = optionalBool(body.linksDisabled, 'linksDisabled')
  if (shellDisabled !== undefined) data.shellDisabled = shellDisabled
  if (linksDisabled !== undefined) data.linksDisabled = linksDisabled

  if (body.limits !== undefined) {
    if (body.limits === null || typeof body.limits !== 'object' || Array.isArray(body.limits)) {
      throw createError({ statusCode: 400, statusMessage: 'limits must be an object.' })
    }
    const wanted = body.limits as Record<string, unknown>
    const fields: [string, string, number, number][] = [
      ['storageQuotaMb', 'Storage (MB)', 1, 1_000_000],
      ['maxWebServices', 'Web services', 0, 1000],
      ['maxShellProjects', 'Shell projects', 0, 1000],
      ['maxBuckets', 'Buckets', 0, 1000],
      ['maxBuilds', 'Concurrent builds', 1, 20],
    ]
    for (const [key, label, min, max] of fields) {
      const value = optionalInt(wanted[key], label, min, max)
      if (value !== undefined) data[key] = value
    }
  }
  if (!Object.keys(data).length) throw createError({ statusCode: 400, statusMessage: 'Nothing to change.' })

  const user = await getUserSummary(event, id).catch(() => null)
  const before = await getAccount(id)
  const account = await prisma.account.upsert({ where: { userId: id }, create: { userId: id, ...data }, update: data })

  // Seules les valeurs qui changent sont consignées (la note n'est pas recopiée en entier)
  const changes: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(data)) {
    const previous = (before as Record<string, unknown> | null)?.[key] ?? null
    if (previous !== value) changes[key] = key === 'note' ? 'updated' : { from: previous, to: value }
  }
  await audit(event, { action: 'user.update', targetType: 'user', targetId: id, targetName: user?.email || id, details: changes })

  return { ok: true, updatedAt: account.updatedAt.toISOString() }
})
