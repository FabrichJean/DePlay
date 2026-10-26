// Historique des connexions : une ligne par session (connexion, fin, durée), ou la suite des événements (connexions et déconnexions)
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const view = queryChoice(event, 'view', ['sessions', 'events'] as const, 'sessions')
  const { page, pageSize, skip } = pageOf(event, 50)

  // Relit chez Clerk l'état des sessions ouvertes, sans faire attendre la page plus de quelques secondes
  await Promise.race([syncSessions(event).catch((error) => console.warn(`session sync failed: ${(error as Error).message}`)), new Promise((resolve) => setTimeout(resolve, 6000))])

  const where = await sessionsWhere(event)
  const day = Date.now() - 24 * 60 * 60_000
  const month = new Date(Date.now() - 30 * 24 * 60 * 60_000)

  const [open, started24, users24, endedRecent] = await Promise.all([
    prisma.authSession.findMany({ where: { status: 'active' }, select: { lastSeenAt: true } }),
    prisma.authSession.count({ where: { startedAt: { gte: new Date(day) } } }),
    prisma.authSession.groupBy({ by: ['userId'], where: { OR: [{ startedAt: { gte: new Date(day) } }, { lastSeenAt: { gte: new Date(day) } }] } }),
    prisma.authSession.findMany({ where: { status: { not: 'active' }, endedAt: { gte: month } }, select: { startedAt: true, endedAt: true }, take: 5000 }),
  ])
  const durations = endedRecent.map((row) => (row.endedAt as Date).getTime() - row.startedAt.getTime()).filter((value) => value >= 0).sort((a, b) => a - b)
  const summary = {
    open: open.length,
    online: open.filter((row) => Date.now() - row.lastSeenAt.getTime() < 5 * 60_000).length,
    started24h: started24,
    users24h: users24.length,
    avgDurationMs: durations.length ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length) : null,
    medianDurationMs: durations.length ? durations[Math.floor(durations.length / 2)] : null,
    sampled: durations.length,
  }

  if (view === 'sessions') {
    const [rows, total] = await Promise.all([
      prisma.authSession.findMany({ where, orderBy: { startedAt: 'desc' }, skip, take: pageSize }),
      prisma.authSession.count({ where }),
    ])
    const users = await sessionUsers(event, rows.map((row) => row.userId))
    return { view, page, pageSize, total, summary, items: rows.map((row) => sessionView(row, users)) }
  }

  // Événements : chaque session donne une connexion, et une déconnexion (ou expiration, révocation…) si elle est terminée.
  // On part des sessions dont l'un des deux moments tombe dans la période, puis on trie et on pagine les événements.
  const { from, to } = sessionRange(event)
  const inRange = (date: Date) => (!from || date >= from) && (!to || date <= to)
  const rows = await prisma.authSession.findMany({ where: await sessionsWhere(event, 'either'), orderBy: { startedAt: 'desc' }, take: 2000 })
  const users = await sessionUsers(event, rows.map((row) => row.userId))
  const events = rows.flatMap((row) => {
    const entry = sessionView(row, users)
    const list = [{ key: `${row.id}:in`, at: entry.startedAt, type: 'sign-in', label: 'Signed in', sessionId: row.id, ...pick(entry) }]
    if (entry.endedAt) list.push({ key: `${row.id}:out`, at: entry.endedAt, type: row.status === 'ended' || row.status === 'removed' ? 'sign-out' : row.status, label: entry.reason, sessionId: row.id, ...pick(entry) })
    return list.filter((item) => inRange(new Date(item.at)))
  }).sort((a, b) => b.at.localeCompare(a.at))
  return { view, page, pageSize, total: events.length, summary, items: events.slice(skip, skip + pageSize) }
})

function pick(view: SessionRow) {
  return { userId: view.userId, user: view.user, ip: view.ip, browser: view.browser, device: view.device, place: view.place, durationMs: view.durationMs }
}
