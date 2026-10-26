// Historique d'une annonce : une ligne par compte (vue, action), ou le journal brut (affichages, fermetures, clics)
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const exists = await prisma.announcement.findUnique({ where: { id }, select: { id: true } })
  if (!exists) throw createError({ statusCode: 404, statusMessage: 'This announcement does not exist.' })
  const view = queryChoice(event, 'view', ['users', 'events'] as const, 'users')
  const { page, pageSize, skip } = pageOf(event, 50)

  if (view === 'users') {
    const where = await viewsWhere(event, id)
    const [rows, total] = await Promise.all([
      prisma.announcementView.findMany({ where, orderBy: { firstViewedAt: 'desc' }, skip, take: pageSize }),
      prisma.announcementView.count({ where }),
    ])
    const users = await sessionUsers(event, rows.map((row) => row.userId))
    return { view, page, pageSize, total, items: rows.map((row) => historyView(row, users)) }
  }

  // Journal brut : le filtre d'action devient un filtre sur le type d'événement
  const filter = queryChoice(event, 'filter', VIEW_FILTERS, 'all')
  const where = { announcementId: id, ...(filter === 'clicked' ? { event: 'clicked' } : filter === 'closed' ? { event: 'closed' } : filter === 'none' ? { event: 'viewed' } : {}) }
  const [rows, total] = await Promise.all([
    prisma.announcementEvent.findMany({ where, orderBy: { at: 'desc' }, skip, take: pageSize }),
    prisma.announcementEvent.count({ where }),
  ])
  const users = await sessionUsers(event, rows.map((row) => row.userId))
  return {
    view, page, pageSize, total,
    items: rows.map((row) => ({ id: row.id, at: row.at.toISOString(), event: row.event, detail: row.detail, ms: row.ms, userId: row.userId, user: users.get(row.userId) ?? null })),
  }
})
