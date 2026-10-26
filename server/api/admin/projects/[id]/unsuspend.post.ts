// Lève la suspension d'un projet ; le worker le remet en ligne depuis son dernier déploiement
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)

  const project = await prisma.project.findUnique({ where: { id } })
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  if (project.status !== 'suspended' || !project.suspendedAt) throw createError({ statusCode: 409, statusMessage: 'This project is not suspended.' })
  if (project.suspendedBy === 'account') {
    throw createError({ statusCode: 409, statusMessage: 'The whole account is suspended. Lift the account suspension instead.' })
  }

  await prisma.project.update({ where: { id }, data: { suspendedAt: null, suspendedReason: '', suspendedBy: '' } })
  await audit(event, { action: 'project.unsuspend', targetType: 'project', targetId: id, targetName: project.name })
  return { ok: true }
})
