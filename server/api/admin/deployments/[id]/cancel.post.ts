// Annule un déploiement en attente (retiré de la file) ou en cours (le worker arrête le build)
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = idParam(event)
  const row = await prisma.deployment.findUnique({ where: { id } })
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Deployment not found' })
  if (row.status !== 'building') throw createError({ statusCode: 409, statusMessage: 'This deployment is not in progress.' })

  let result: string
  if (!row.claimedAt) {
    // Pas encore pris par le worker : on le retire de la file. L'état n'est changé que s'il est toujours en attente.
    const updated = await prisma.deployment.updateMany({ where: { id, status: 'building', claimedAt: null }, data: { status: 'failed' } })
    if (updated.count === 1) {
      if (row.projectId) await prisma.project.updateMany({ where: { id: row.projectId, status: 'building' }, data: { status: 'attention' } })
      result = 'removed from the queue'
    } else {
      const answer = await sendCommand('worker', 'cancel-build', { deploymentId: id }, admin.userId)
      result = answer.result
    }
  } else {
    const answer = await sendCommand('worker', 'cancel-build', { deploymentId: id }, admin.userId)
    if (!answer.ok) throw createError({ statusCode: answer.timedOut ? 504 : 409, statusMessage: answer.result })
    result = answer.result
  }
  await audit(event, { action: 'deployment.cancel', targetType: 'deployment', targetId: id, targetName: row.name, details: { result } })
  return { ok: true, result }
})
