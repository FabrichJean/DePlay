// Tous les buckets : propriétaire, taille, liens de partage
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { page, pageSize, skip } = pageOf(event, 25)
  const q = queryText(event, 'q', 100)
  const where = { type: 'bucket', ...(q ? { OR: [{ name: { contains: q } }, { ownerId: { contains: q } }] } : {}) }

  const [rows, total, shares] = await Promise.all([
    prisma.project.findMany({ where, orderBy: { sourceBytes: 'desc' }, skip, take: pageSize }),
    prisma.project.count({ where }),
    prisma.bucketShare.groupBy({ by: ['projectId'], _count: true }),
  ])
  const owners = await getUserSummaries(event, rows.map((row) => row.ownerId).filter((id): id is string => Boolean(id)))
  return {
    page,
    pageSize,
    total,
    items: rows.map((row) => {
      const owner = row.ownerId ? owners.get(row.ownerId) : null
      return {
        id: row.id,
        name: row.name,
        status: row.status,
        ownerId: row.ownerId,
        owner: owner ? { name: owner.name, email: owner.email } : null,
        bytes: row.sourceBytes,
        files: row.fileCount,
        shares: shares.find((share) => share.projectId === row.id)?._count ?? 0,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      }
    }),
  }
})
