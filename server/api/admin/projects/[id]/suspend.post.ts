// Met un projet hors ligne (site retiré, service arrêté, shell et liens fermés) sans toucher à ses fichiers
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = idParam(event)
  const body = await adminBody(event)
  const reason = text(body.reason, 'reason', { required: true, max: 300 })

  const project = await prisma.project.findUnique({ where: { id } })
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  if (project.status === 'suspended' && project.suspendedAt) throw createError({ statusCode: 409, statusMessage: 'This project is already suspended.' })

  await prisma.project.update({
    where: { id },
    data: { status: 'suspended', suspendedAt: new Date(), suspendedReason: reason, suspendedBy: 'admin' },
  })
  // Un déploiement en attente ou en cours ne doit pas republier le projet
  await prisma.deployment.updateMany({ where: { projectId: id, status: 'building', claimedAt: null }, data: { status: 'failed' } })
  await queueCommand('shell', 'kill-session', { projectId: id }, admin.userId)

  await audit(event, { action: 'project.suspend', targetType: 'project', targetId: id, targetName: project.name, details: { reason, previousStatus: project.status } })
  return { ok: true }
})
