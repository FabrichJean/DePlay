// Export de l'historique d'une annonce (une ligne par compte, avec les mêmes filtres que la page) en CSV ou en JSON. L'export est journalisé.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const announcement = await prisma.announcement.findUnique({ where: { id }, select: { title: true } })
  if (!announcement) throw createError({ statusCode: 404, statusMessage: 'This announcement does not exist.' })
  const format = queryChoice(event, 'format', ['csv', 'json'] as const, 'csv')
  const rows = await prisma.announcementView.findMany({ where: await viewsWhere(event, id), orderBy: { firstViewedAt: 'asc' }, take: 50_000 })
  const users = await sessionUsers(event, rows.map((row) => row.userId))
  const items = rows.map((row) => historyView(row, users))
  await audit(event, { action: 'announcement.export', targetType: 'announcement', targetId: id, targetName: announcement.title, details: { format, rows: items.length } })

  const stamp = new Date().toISOString().slice(0, 10)
  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseHeader(event, 'content-disposition', `attachment; filename="deplay-announcement-${id}-${stamp}.${format}"`)
  if (format === 'json') {
    setResponseHeader(event, 'content-type', 'application/json; charset=utf-8')
    return JSON.stringify(items, null, 2)
  }
  // Une cellule qui commence par = + - @ serait interprétée comme une formule par un tableur : on la neutralise
  const cell = (value: unknown) => {
    let textValue = String(value ?? '')
    if (/^[=+\-@\t\r]/.test(textValue)) textValue = `'${textValue}`
    return `"${textValue.replace(/"/g, '""')}"`
  }
  const lines = ['userId,name,email,firstViewedAt,lastViewedAt,views,outcome,closedAt,clickedAt,closedVia,secondsToAction,slidesSeen']
  for (const item of items) {
    lines.push([item.userId, item.user?.name ?? '', item.user?.email ?? '', item.firstViewedAt, item.lastViewedAt, item.views, item.outcome, item.closedAt ?? '', item.clickedAt ?? '', item.closeVia, item.actionMs === null ? '' : Math.round(item.actionMs / 1000), item.slidesSeen].map(cell).join(','))
  }
  setResponseHeader(event, 'content-type', 'text/csv; charset=utf-8')
  return lines.join('\n')
})
