// Retire un domaine personnalisé (le worker supprime sa configuration nginx et son certificat dans la minute)
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const row = await prisma.customDomain.findUnique({ where: { id } })
  if (!row) throw createError({ statusCode: 404, statusMessage: 'This domain does not exist.' })
  const project = await prisma.project.findUnique({ where: { id: row.projectId }, select: { name: true } })
  await prisma.customDomain.delete({ where: { id } })
  await audit(event, { action: 'domain.remove', targetType: 'project', targetId: row.projectId, targetName: row.domain, details: { project: project?.name ?? '', status: row.status } })
  return { ok: true }
})
