// Export du journal (avec les mêmes filtres que la page) en CSV ou en JSON. L'export est lui-même journalisé.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const format = queryChoice(event, 'format', ['csv', 'json'] as const, 'csv')
  const rows = await prisma.auditLog.findMany({ where: auditWhere(event), orderBy: { id: 'asc' }, take: 50_000 })
  await audit(event, { action: 'audit.export', targetType: 'audit', details: { format, rows: rows.length } })

  const stamp = new Date().toISOString().slice(0, 10)
  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseHeader(event, 'content-disposition', `attachment; filename="deplay-audit-${stamp}.${format}"`)
  if (format === 'json') {
    setResponseHeader(event, 'content-type', 'application/json; charset=utf-8')
    return JSON.stringify(rows.map((row) => ({ ...auditView(row), hash: row.hash, prevHash: row.prevHash })), null, 2)
  }

  // Une cellule qui commence par = + - @ serait interprétée comme une formule par un tableur : on la neutralise
  const cell = (value: unknown) => {
    let textValue = String(value ?? '')
    if (/^[=+\-@\t\r]/.test(textValue)) textValue = `'${textValue}`
    return `"${textValue.replace(/"/g, '""')}"`
  }
  const lines = ['id,time,actor,action,targetType,targetId,target,details,ip,hash']
  for (const row of rows) {
    lines.push([row.id, row.createdAt.toISOString(), row.actorName, row.action, row.targetType, row.targetId, row.targetName, row.details, row.ip, row.hash].map(cell).join(','))
  }
  setResponseHeader(event, 'content-type', 'text/csv; charset=utf-8')
  return lines.join('\n')
})
