// Tous les liens publics de fichiers (buckets) de la plateforme
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { page, pageSize, skip } = pageOf(event, 25)

  await prisma.bucketShare.deleteMany({ where: { expiresAt: { lt: new Date() } } })
  const [rows, total] = await Promise.all([
    prisma.bucketShare.findMany({ orderBy: { createdAt: 'desc' }, skip, take: pageSize }),
    prisma.bucketShare.count(),
  ])
  const projects = await prisma.project.findMany({ where: { id: { in: rows.map((row) => row.projectId) } }, select: { id: true, name: true } })
  const owners = await getUserSummaries(event, rows.map((row) => row.ownerId))
  const origin = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin
  return {
    page,
    pageSize,
    total,
    items: rows.map((row) => {
      const owner = owners.get(row.ownerId)
      return {
        id: row.id,
        bucket: projects.find((project) => project.id === row.projectId)?.name ?? row.projectId,
        bucketId: row.projectId,
        path: row.path,
        // Le jeton complet n'est jamais renvoyé : un lien public est un secret partagé
        link: `${origin}/s/${row.token.slice(0, 6)}…`,
        owner: owner ? { id: owner.id, name: owner.name, email: owner.email } : { id: row.ownerId, name: row.ownerId, email: '' },
        downloads: row.downloads,
        expiresAt: row.expiresAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
      }
    }),
  }
})
