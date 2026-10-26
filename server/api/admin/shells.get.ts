// Sessions de shell ouvertes, liens publics, adresses bloquées, billets récents
export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const [shell, tickets] = await Promise.all([
    readSnapshot<ShellSnapshot>('shell'),
    prisma.shellTicket.count({ where: { createdAt: { gte: new Date(Date.now() - 24 * 60 * 60_000) } } }),
  ])
  const sessions = shell.data?.sessions ?? []
  const owners = await getUserSummaries(event, sessions.map((session) => session.ownerId))

  return {
    alive: shell.alive,
    updatedAt: shell.updatedAt?.toISOString() ?? null,
    startedAt: shell.data?.startedAt ?? null,
    maxSessions: shell.data?.maxSessions ?? null,
    starting: shell.data?.starting ?? 0,
    tickets24h: tickets,
    bannedIps: shell.data?.bannedIps ?? [],
    openByIp: shell.data?.openByIp ?? [],
    sessions: sessions.map((session) => {
      const owner = owners.get(session.ownerId)
      return { ...session, owner: owner ? { id: owner.id, name: owner.name, email: owner.email } : { id: session.ownerId, name: session.ownerId, email: '' } }
    }),
  }
})
