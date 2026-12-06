import { flushActivity } from '../../utils/activity'

// Journal d'activité de la plateforme : filtres, pagination, résumé par utilisateur
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  // Les lignes encore en attente d'écriture doivent apparaître tout de suite
  await flushActivity()
  const { page, pageSize, skip } = pageOf(event, 50)
  const where = activityWhere(event)
  const [rows, total] = await Promise.all([
    prisma.activityLog.findMany({ where, orderBy: { id: 'desc' }, skip, take: pageSize }),
    prisma.activityLog.count({ where }),
  ])
  const users = await sessionUsers(event, [...new Set(rows.map((row) => row.userId).filter(Boolean))])
  return { page, pageSize, total, items: rows.map((row) => activityView(row, users)) }
})
