// Tous les jetons CLI (jamais le jeton lui-même : seul son début est conservé)
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { page, pageSize, skip } = pageOf(event, 25)
  const filter = queryChoice(event, 'filter', ['all', 'shell', 'unused', 'stale'] as const, 'all')
  const staleBefore = new Date(Date.now() - 90 * 24 * 60 * 60_000)

  const where = filter === 'shell' ? { allowShell: true } : filter === 'unused' ? { lastUsedAt: null } : filter === 'stale' ? { OR: [{ lastUsedAt: { lt: staleBefore } }, { lastUsedAt: null, createdAt: { lt: staleBefore } }] } : {}
  const [rows, total] = await Promise.all([
    prisma.apiToken.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: pageSize }),
    prisma.apiToken.count({ where }),
  ])
  const owners = await getUserSummaries(event, rows.map((row) => row.userId))
  return {
    page,
    pageSize,
    total,
    items: rows.map((row) => {
      const owner = owners.get(row.userId)
      return {
        id: row.id,
        name: row.name,
        prefix: row.prefix,
        allowShell: row.allowShell,
        allowAdmin: row.allowAdmin,
        expiresAt: row.expiresAt?.toISOString() ?? null,
        owner: owner ? { id: owner.id, name: owner.name, email: owner.email } : { id: row.userId, name: row.userId, email: '' },
        lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
      }
    }),
  }
})
