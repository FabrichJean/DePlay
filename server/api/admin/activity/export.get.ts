import { flushActivity } from '../../../utils/activity'

// Export du journal d'activité (mêmes filtres que la page) en CSV ou en JSON. L'export est lui-même journalisé dans l'audit d'administration.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  await flushActivity()
  const format = queryChoice(event, 'format', ['csv', 'json'] as const, 'csv')
  const rows = await prisma.activityLog.findMany({ where: activityWhere(event, false), orderBy: { id: 'asc' }, take: 100_000 })
  await audit(event, { action: 'activity.export', targetType: 'activity', details: { format, rows: rows.length } })

  const stamp = new Date().toISOString().slice(0, 10)
  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseHeader(event, 'content-disposition', `attachment; filename="deplay-activity-${stamp}.${format}"`)
  const users = new Map<string, { name: string, email: string }>()
  if (format === 'json') {
    setResponseHeader(event, 'content-type', 'application/json; charset=utf-8')
    return JSON.stringify(rows.map((row) => activityView(row, users)), null, 2)
  }

  // Une cellule qui commence par = + - @ serait interprétée comme une formule par un tableur : on la neutralise
  const cell = (value: unknown) => {
    let textValue = String(value ?? '')
    if (/^[=+\-@\t\r]/.test(textValue)) textValue = `'${textValue}`
    return `"${textValue.replace(/"/g, '""')}"`
  }
  const lines = ['id,time,userId,via,tokenName,kind,action,method,path,status,durationMs,targetType,targetId,target,details,ip,userAgent']
  for (const row of rows) {
    lines.push([row.id, row.createdAt.toISOString(), row.userId, row.via, row.tokenName, row.kind, row.action, row.method, row.path, row.status, row.durationMs, row.targetType, row.targetId, row.targetName, row.details, row.ip, row.userAgent].map(cell).join(','))
  }
  setResponseHeader(event, 'content-type', 'text/csv; charset=utf-8')
  return lines.join('\n')
})
