// Journal d'audit : filtres, pagination
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { page, pageSize, skip } = pageOf(event, 50)
  const where = auditWhere(event)
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { id: 'desc' }, skip, take: pageSize }),
    prisma.auditLog.count({ where }),
  ])
  return { page, pageSize, total, items: rows.map(auditView) }
})
