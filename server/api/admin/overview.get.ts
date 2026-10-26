// Vue d'ensemble : chiffres clés, état des processus, alertes à traiter
export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const since = new Date(Date.now() - 24 * 60 * 60_000)
  const week = new Date(Date.now() - 7 * 24 * 60 * 60_000)
  const roots = storageRoots()

  const [
    projectsByType, projectsByStatus, owners, deploymentsByStatus, queued, failed24h, deployed24h, suspendedAccounts, suspendedProjects,
    tokens, shares, storage, worker, shell, disk, recentAudit, auditCount, clerkTotal, signups, newOwners,
  ] = await Promise.all([
    prisma.project.groupBy({ by: ['type'], _count: true }),
    prisma.project.groupBy({ by: ['status'], _count: true }),
    prisma.project.groupBy({ by: ['ownerId'], _count: true }),
    prisma.deployment.groupBy({ by: ['status'], _count: true }),
    prisma.deployment.count({ where: { status: 'building', claimedAt: null } }),
    prisma.deployment.count({ where: { status: 'failed', createdAt: { gte: since } } }),
    prisma.deployment.count({ where: { status: 'deployed', createdAt: { gte: since } } }),
    prisma.account.count({ where: { suspendedAt: { not: null } } }),
    prisma.project.count({ where: { status: 'suspended' } }),
    prisma.apiToken.count(),
    prisma.bucketShare.count(),
    prisma.project.aggregate({ _sum: { sourceBytes: true, outputBytes: true, fileCount: true } }),
    readSnapshot<WorkerSnapshot>('worker'),
    readSnapshot<ShellSnapshot>('shell'),
    diskOf(roots.projects),
    prisma.auditLog.findMany({ orderBy: { id: 'desc' }, take: 8 }),
    prisma.auditLog.count(),
    getClerkCount(event),
    getRecentSignups(event, 5),
    prisma.project.groupBy({ by: ['ownerId'], where: { createdAt: { gte: week } }, _count: true }),
  ])

  const count = (rows: { _count: number, type?: string, status?: string }[], key: 'type' | 'status', value: string) =>
    rows.find((row) => row[key] === value)?._count ?? 0

  const alerts: { level: 'danger' | 'warning' | 'info', text: string, to?: string }[] = []
  if (!worker.alive) alerts.push({ level: 'danger', text: 'The build worker is not reporting (stopped or stuck). Builds are not processed.', to: '/admin/system' })
  if (!shell.alive) alerts.push({ level: 'danger', text: 'The shell server is not reporting. Shells and public links are down.', to: '/admin/system' })
  if (disk && disk.percent >= 90) alerts.push({ level: 'danger', text: `The disk holding the storage is ${disk.percent}% full.`, to: '/admin/storage' })
  else if (disk && disk.percent >= 80) alerts.push({ level: 'warning', text: `The disk holding the storage is ${disk.percent}% full.`, to: '/admin/storage' })
  if (failed24h >= 5) alerts.push({ level: 'warning', text: `${failed24h} deployments failed in the last 24 hours.`, to: '/admin/deployments?status=failed' })
  if (queued >= 5) alerts.push({ level: 'warning', text: `${queued} builds are waiting in the queue.`, to: '/admin/deployments?status=queued' })
  const controls = await getControls()
  if (controls.buildsPaused || controls.shellsPaused || controls.uploadsPaused) {
    alerts.push({ level: 'info', text: `Paused: ${[controls.buildsPaused && 'deployments', controls.shellsPaused && 'shells', controls.uploadsPaused && 'uploads'].filter(Boolean).join(', ')}.`, to: '/admin/settings' })
  }
  const domainProblems = await prisma.customDomain.count({ where: { OR: [{ status: 'error' }, { status: 'active', certExpiresAt: { lt: new Date(Date.now() + 14 * 24 * 60 * 60_000) } }] } })
  if (domainProblems) alerts.push({ level: 'warning', text: `${domainProblems} custom domain${domainProblems > 1 ? 's need' : ' needs'} attention (error or certificate expiring).`, to: '/admin/domains' })
  if (!adminConfigured()) alerts.push({ level: 'warning', text: 'No administrator is configured in .env.' })

  return {
    users: {
      total: clerkTotal,
      withProjects: owners.filter((row) => row.ownerId).length,
      suspended: suspendedAccounts,
      newThisWeek: newOwners.filter((row) => row.ownerId).length,
      recent: signups,
    },
    projects: {
      total: projectsByType.reduce((sum, row) => sum + row._count, 0),
      websites: count(projectsByType, 'type', 'website'),
      services: count(projectsByType, 'type', 'webservice'),
      shells: count(projectsByType, 'type', 'shell'),
      buckets: count(projectsByType, 'type', 'bucket'),
      live: count(projectsByStatus, 'status', 'live'),
      building: count(projectsByStatus, 'status', 'building'),
      attention: count(projectsByStatus, 'status', 'attention'),
      suspended: suspendedProjects,
    },
    deployments: {
      total: deploymentsByStatus.reduce((sum, row) => sum + row._count, 0),
      queued,
      building: count(deploymentsByStatus, 'status', 'building') - queued,
      deployed24h,
      failed24h,
    },
    storage: {
      bytes: (storage._sum.sourceBytes ?? 0) + (storage._sum.outputBytes ?? 0),
      files: storage._sum.fileCount ?? 0,
      disk,
    },
    runtime: {
      worker: { alive: worker.alive, activeBuilds: worker.data?.activeBuilds.length ?? 0, maxBuilds: worker.data?.maxBuilds ?? null },
      shell: { alive: shell.alive, sessions: shell.data?.sessions.length ?? 0, maxSessions: shell.data?.maxSessions ?? null, links: shell.data?.sessions.reduce((sum, session) => sum + session.links.length, 0) ?? 0 },
    },
    security: { tokens, shares, audit: auditCount },
    alerts,
    recentAudit: recentAudit.map(auditView),
  }
})
