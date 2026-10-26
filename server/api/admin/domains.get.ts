// Domaines personnalisés de tous les comptes : état, certificat, projet et propriétaire
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { page, pageSize, skip } = pageOf(event, 25)
  const filter = queryChoice(event, 'filter', ['all', 'active', 'pending', 'error', 'expiring'] as const, 'all')
  const soon = new Date(Date.now() + 14 * 24 * 60 * 60_000)
  const where = filter === 'expiring' ? { status: 'active', certExpiresAt: { lt: soon } } : filter === 'all' ? {} : filter === 'pending' ? { status: { in: ['pending', 'issuing'] } } : { status: filter }

  const [rows, total, support] = await Promise.all([
    prisma.customDomain.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: pageSize }),
    prisma.customDomain.count({ where }),
    domainSupport(),
  ])
  const projects = await prisma.project.findMany({ where: { id: { in: rows.map((row) => row.projectId) } }, select: { id: true, name: true, ownerId: true } })
  const owners = await getUserSummaries(event, projects.map((project) => project.ownerId).filter((id): id is string => Boolean(id)))
  return {
    page, pageSize, total,
    ready: support.ready,
    readyDetail: support.detail,
    items: rows.map((row) => {
      const project = projects.find((item) => item.id === row.projectId)
      const owner = project?.ownerId ? owners.get(project.ownerId) : null
      return {
        id: row.id,
        domain: row.domain,
        status: row.status,
        detail: row.detail,
        project: project ? { id: project.id, name: project.name } : null,
        owner: owner ? { id: owner.id, name: owner.name } : null,
        certExpiresAt: row.certExpiresAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
      }
    }),
  }
})
