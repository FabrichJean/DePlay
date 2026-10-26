// Liste des comptes (Clerk) avec ce qu'ils ont sur la plateforme
export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const { page, pageSize, skip } = pageOf(event, 25)
  const q = queryText(event, 'q', 100)
  const filter = queryChoice(event, 'filter', ['all', 'suspended', 'owners', 'missing'] as const, 'all')
  const order = queryChoice(event, 'order', ['-created_at', '+created_at', '-last_sign_in_at', '-last_active_at'] as const, '-created_at')

  let users: UserSummary[] = []
  let total = 0
  let missing: string[] = []

  if (filter === 'all') {
    const result = await listUsers(event, { query: q, limit: pageSize, offset: skip, orderBy: order })
    users = result.users
    total = result.total
  } else {
    // Filtres calculés à partir de la base de la plateforme, puis complétés par Clerk
    let ids: string[]
    if (filter === 'suspended') {
      ids = (await prisma.account.findMany({ where: { suspendedAt: { not: null } }, select: { userId: true }, orderBy: { suspendedAt: 'desc' } })).map((row) => row.userId)
    } else {
      ids = (await prisma.project.groupBy({ by: ['ownerId'], where: { ownerId: { not: null } }, _max: { updatedAt: true }, orderBy: { _max: { updatedAt: 'desc' } } })).map((row) => row.ownerId as string)
    }
    const known = await getUserSummaries(event, ids)
    if (filter === 'missing') ids = ids.filter((id) => !known.has(id))
    total = ids.length
    const slice = ids.slice(skip, skip + pageSize)
    if (filter === 'missing') missing = slice
    else users = slice.map((id) => known.get(id)).filter((user): user is UserSummary => Boolean(user))
    if (q && filter !== 'missing') {
      const needle = q.toLowerCase()
      users = users.filter((user) => user.name.toLowerCase().includes(needle) || user.email.toLowerCase().includes(needle) || user.id.includes(needle))
    }
  }

  const ids = [...users.map((user) => user.id), ...missing]
  const [projects, accounts, tokens] = ids.length
    ? await Promise.all([
        prisma.project.groupBy({ by: ['ownerId'], where: { ownerId: { in: ids } }, _count: true, _sum: { sourceBytes: true, outputBytes: true } }),
        prisma.account.findMany({ where: { userId: { in: ids } } }),
        prisma.apiToken.groupBy({ by: ['userId'], where: { userId: { in: ids } }, _count: true }),
      ])
    : [[], [], []]

  const view = async (id: string, user: UserSummary | null) => {
    const owned = projects.find((row) => row.ownerId === id)
    const account = accounts.find((row) => row.userId === id)
    return {
      id,
      user,
      projects: owned?._count ?? 0,
      storageBytes: (owned?._sum.sourceBytes ?? 0) + (owned?._sum.outputBytes ?? 0),
      tokens: tokens.find((row) => row.userId === id)?._count ?? 0,
      suspended: Boolean(account?.suspendedAt),
      suspendedReason: account?.suspendedReason ?? '',
      restricted: Boolean(account?.shellDisabled || account?.linksDisabled),
      customLimits: Boolean(account && (account.storageQuotaMb != null || account.maxWebServices != null || account.maxShellProjects != null || account.maxBuckets != null || account.maxBuilds != null)),
      admin: await isAdmin(event, id),
      note: Boolean(account?.note),
    }
  }

  return {
    page,
    pageSize,
    total,
    items: await Promise.all([...users.map((user) => view(user.id, user)), ...missing.map((id) => view(id, null))]),
  }
})
