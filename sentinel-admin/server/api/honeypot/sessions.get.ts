// Liste des sessions du faux shell SSH (deploy/honeypot/) : qui s'est connecté, avec quel mot de passe, combien de
// commandes, quand. Chaque ligne mène à la transcription complète (voir [id].get.ts).
export default defineEventHandler(async (event) => {
  const { page, pageSize, skip } = pageOf(event, 30)
  const status = queryChoice(event, 'status', ['all', 'active', 'ended'] as const, 'all')
  const q = queryText(event, 'q', 100)

  const where: Record<string, unknown> = {}
  if (status !== 'all') where.status = status
  if (q) {
    where.OR = [
      { ip: { contains: q } },
      { user: { contains: q } },
      { clientBanner: { contains: q } },
      { commands: { some: { command: { contains: q } } } },
    ]
  }

  const [rows, total, today, activeCount, distinctIpsToday] = await Promise.all([
    prisma.honeypotSession.findMany({ where, orderBy: [{ startedAt: 'desc' }], skip, take: pageSize }),
    prisma.honeypotSession.count({ where }),
    prisma.honeypotSession.count({ where: { startedAt: { gte: new Date(Date.now() - 24 * 3_600_000) } } }),
    prisma.honeypotSession.count({ where: { status: 'active' } }),
    prisma.honeypotSession.findMany({ where: { startedAt: { gte: new Date(Date.now() - 24 * 3_600_000) } }, select: { ip: true }, distinct: ['ip'] }),
  ])

  return {
    page, pageSize, total,
    items: rows.map((row) => ({
      id: row.id, sessionId: row.sessionId, ip: row.ip, clientBanner: row.clientBanner, user: row.user,
      startedAt: row.startedAt.toISOString(), endedAt: row.endedAt?.toISOString() ?? null, status: row.status,
      commandCount: row.commandCount, authTries: row.authTries,
      passwords: (() => { try { return JSON.parse(row.passwords) } catch { return [] } })(),
    })),
    summary: { last24h: today, active: activeCount, distinctIpsLast24h: distinctIpsToday.length },
  }
})
