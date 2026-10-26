// Supprime les lignes des déploiements échoués plus vieux que N jours (jamais le dernier déploiement d'un projet)
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const body = await adminBody(event)
  const days = optionalInt(body.olderThanDays, 'olderThanDays', 1, 3650)
  if (!days) throw createError({ statusCode: 400, statusMessage: 'olderThanDays is required.' })
  const before = new Date(Date.now() - days * 24 * 60 * 60_000)

  // On garde le déploiement le plus récent de chaque projet, quel que soit son état
  const latest = await prisma.deployment.groupBy({ by: ['projectId'], _max: { createdAt: true } })
  const keep = await prisma.deployment.findMany({
    where: { OR: latest.filter((row) => row._max.createdAt).map((row) => ({ projectId: row.projectId, createdAt: row._max.createdAt as Date })) },
    select: { id: true },
  })
  const result = await prisma.deployment.deleteMany({ where: { status: 'failed', createdAt: { lt: before }, id: { notIn: keep.map((row) => row.id) } } })
  await audit(event, { action: 'deployment.prune', targetType: 'deployment', details: { olderThanDays: days, deleted: result.count } })
  return { ok: true, deleted: result.count }
})
