import type { Prisma } from '@prisma/client'

// Tous les projets de la plateforme, tous comptes confondus
export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const { page, pageSize, skip } = pageOf(event, 25)
  const q = queryText(event, 'q', 100)
  const type = queryChoice(event, 'type', ['all', 'website', 'webservice', 'shell', 'bucket'] as const, 'all')
  const status = queryChoice(event, 'status', ['all', 'live', 'building', 'attention', 'suspended'] as const, 'all')
  const sort = queryChoice(event, 'sort', ['updated', 'created', 'size', 'name'] as const, 'updated')
  const owner = queryText(event, 'owner', 64)

  const where: Prisma.ProjectWhereInput = {}
  if (type !== 'all') where.type = type
  if (status !== 'all') where.status = status
  if (owner && /^[A-Za-z0-9_-]+$/.test(owner)) where.ownerId = owner
  if (q) where.OR = [{ name: { contains: q } }, { repository: { contains: q } }, { ownerId: { contains: q } }, { id: { contains: q } }]

  const orderBy: Prisma.ProjectOrderByWithRelationInput =
    sort === 'created' ? { createdAt: 'desc' } : sort === 'size' ? { sourceBytes: 'desc' } : sort === 'name' ? { name: 'asc' } : { updatedAt: 'desc' }

  const [rows, total, counts] = await Promise.all([
    prisma.project.findMany({ where, orderBy, skip, take: pageSize }),
    prisma.project.count({ where }),
    prisma.deployment.groupBy({ by: ['projectId'], _count: true }),
  ])
  const owners = await getUserSummaries(event, rows.map((row) => row.ownerId).filter((id): id is string => Boolean(id)))

  return {
    page,
    pageSize,
    total,
    items: rows.map((row) => {
      const user = row.ownerId ? owners.get(row.ownerId) : null
      return {
        id: row.id,
        name: row.name,
        type: row.type,
        status: row.status,
        url: row.url,
        source: row.source,
        repository: row.repository,
        runtime: row.runtime,
        ownerId: row.ownerId,
        owner: user ? { name: user.name, email: user.email } : null,
        bytes: row.sourceBytes + row.outputBytes,
        files: row.fileCount,
        deployments: counts.find((count) => count.projectId === row.id)?._count ?? 0,
        suspendedReason: row.suspendedReason,
        suspendedBy: row.suspendedBy,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      }
    }),
  }
})
