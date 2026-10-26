// Export de l'historique des connexions (mêmes filtres que la page) en CSV ou en JSON. L'export est lui-même journalisé.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const format = queryChoice(event, 'format', ['csv', 'json'] as const, 'csv')
  const rows = await prisma.authSession.findMany({ where: await sessionsWhere(event), orderBy: { startedAt: 'desc' }, take: 20_000 })
  const users = await sessionUsers(event, rows.map((row) => row.userId))
  const items = rows.map((row) => sessionView(row, users))
  await audit(event, { action: 'sessions.export', targetType: 'sessions', details: { format, rows: items.length } })

  const stamp = new Date().toISOString().slice(0, 10)
  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseHeader(event, 'content-disposition', `attachment; filename="deplay-sessions-${stamp}.${format}"`)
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
  const lines = ['session,userId,name,email,signedIn,endedAt,status,durationSeconds,ip,browser,device,place']
  for (const item of items) {
    lines.push([item.id, item.userId, item.user?.name ?? '', item.user?.email ?? '', item.startedAt, item.endedAt ?? '', item.status, Math.round(item.durationMs / 1000), item.ip, item.browser, item.device, item.place].map(cell).join(','))
  }
  setResponseHeader(event, 'content-type', 'text/csv; charset=utf-8')
  return lines.join('\n')
})
