import type { Prisma } from '@prisma/client'

// Tous les déploiements, avec la file d'attente et les builds en cours
export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const { page, pageSize, skip } = pageOf(event, 25)
  const q = queryText(event, 'q', 100)
  const status = queryChoice(event, 'status', ['all', 'queued', 'building', 'deployed', 'failed'] as const, 'all')
  const project = queryText(event, 'project', 64)

  const where: Prisma.DeploymentWhereInput = {}
  if (status === 'queued') Object.assign(where, { status: 'building', claimedAt: null })
  else if (status === 'building') Object.assign(where, { status: 'building', claimedAt: { not: null } })
  else if (status !== 'all') where.status = status
  if (project && /^[A-Za-z0-9_-]+$/.test(project)) where.projectId = project
  if (q) where.OR = [{ name: { contains: q } }, { id: { contains: q } }, { commit: { contains: q } }]

  const [rows, total, worker] = await Promise.all([
    prisma.deployment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: pageSize,
      select: { id: true, projectId: true, name: true, status: true, branch: true, commit: true, duration: true, url: true, createdAt: true, claimedAt: true },
    }),
    prisma.deployment.count({ where }),
    readSnapshot<WorkerSnapshot>('worker'),
  ])
  const projects = await prisma.project.findMany({ where: { id: { in: rows.map((row) => row.projectId).filter((id): id is string => Boolean(id)) } }, select: { id: true, ownerId: true, type: true } })
  const owners = await getUserSummaries(event, projects.map((row) => row.ownerId).filter((id): id is string => Boolean(id)))

  return {
    page,
    pageSize,
    total,
    worker: { alive: worker.alive, active: worker.data?.activeBuilds ?? [], max: worker.data?.maxBuilds ?? null, paused: worker.data?.paused ?? false },
    items: rows.map((row) => {
      const owner = projects.find((item) => item.id === row.projectId)
      const user = owner?.ownerId ? owners.get(owner.ownerId) : null
      return {
        id: row.id,
        projectId: row.projectId,
        name: row.name,
        type: owner?.type ?? null,
        status: row.status === 'building' && !row.claimedAt ? 'queued' : row.status,
        branch: row.branch,
        commit: row.commit,
        duration: row.duration,
        url: row.url,
        ownerId: owner?.ownerId ?? null,
        owner: user ? { name: user.name, email: user.email } : null,
        createdAt: row.createdAt.toISOString(),
      }
    }),
  }
})
