// Fiche d'un compte : identité (Clerk), état sur la plateforme, projets, jetons, limites, historique d'administration
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)

  const [user, account, projects, tokens, history, shell] = await Promise.all([
    getUserSummary(event, id, true).catch(() => null),
    getAccount(id),
    prisma.project.findMany({ where: { ownerId: id }, orderBy: { updatedAt: 'desc' } }),
    prisma.apiToken.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, select: { id: true, name: true, prefix: true, allowShell: true, lastUsedAt: true, createdAt: true } }),
    prisma.auditLog.findMany({ where: { targetType: 'user', targetId: id }, orderBy: { id: 'desc' }, take: 25 }),
    readSnapshot<ShellSnapshot>('shell'),
  ])

  if (!user && !account && !projects.length && !tokens.length) {
    throw createError({ statusCode: 404, statusMessage: 'No such account.' })
  }
  const deployments = await prisma.deployment.findMany({
    where: { projectId: { in: projects.map((project) => project.id) } },
    orderBy: { createdAt: 'desc' },
    take: 10,
    select: { id: true, name: true, status: true, createdAt: true, duration: true, projectId: true },
  })

  const effective = effectiveLimits(account)
  const storageBytes = projects.reduce((sum, project) => sum + project.sourceBytes + project.outputBytes, 0)
  const count = (type: string) => projects.filter((project) => project.type === type).length

  return {
    id,
    user,
    deletedInClerk: !user,
    admin: await isAdmin(event, id),
    account: account && {
      suspended: Boolean(account.suspendedAt),
      suspendedAt: account.suspendedAt?.toISOString() ?? null,
      suspendedReason: account.suspendedReason,
      note: account.note,
      shellDisabled: account.shellDisabled,
      linksDisabled: account.linksDisabled,
      limits: {
        storageQuotaMb: account.storageQuotaMb,
        maxWebServices: account.maxWebServices,
        maxShellProjects: account.maxShellProjects,
        maxBuckets: account.maxBuckets,
        maxBuilds: account.maxBuilds,
      },
    },
    defaults: {
      storageQuotaMb: Math.round(limits.storageQuotaBytes / 1024 / 1024),
      maxWebServices: limits.maxWebServicesPerUser,
      maxShellProjects: limits.maxShellProjectsPerUser,
      maxBuckets: limits.maxBucketsPerUser,
      maxBuilds: limits.maxBuildsPerUser,
    },
    usage: {
      storageBytes,
      storageQuotaBytes: effective.storageQuotaBytes,
      webServices: count('webservice'),
      shells: count('shell'),
      buckets: count('bucket'),
      websites: count('website'),
    },
    shellOpen: shell.data?.sessions.find((session) => session.ownerId === id) ?? null,
    projects: projects.map((project) => ({
      id: project.id,
      name: project.name,
      type: project.type,
      status: project.status,
      url: project.url,
      bytes: project.sourceBytes + project.outputBytes,
      updatedAt: project.updatedAt.toISOString(),
    })),
    tokens: tokens.map((token) => ({ ...token, lastUsedAt: token.lastUsedAt?.toISOString() ?? null, createdAt: token.createdAt.toISOString() })),
    deployments: deployments.map((row) => ({ id: row.id, name: row.name, status: row.status, createdAt: row.createdAt.toISOString(), duration: row.duration, projectId: row.projectId })),
    history: history.map(auditView),
  }
})
