// Lève la suspension d'un compte ; ses projets sont republiés par le worker
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)

  const account = await getAccount(id)
  if (!account?.suspendedAt) throw createError({ statusCode: 409, statusMessage: 'This account is not suspended.' })

  const user = await getUserSummary(event, id).catch(() => null)
  await prisma.account.update({ where: { userId: id }, data: { suspendedAt: null, suspendedReason: '' } })
  markSuspended(id, null)

  // Statut « suspended » sans date : le worker rétablit le projet (voir restoreSuspended)
  const projects = await prisma.project.updateMany({
    where: { ownerId: id, status: 'suspended', suspendedBy: 'account' },
    data: { suspendedAt: null, suspendedReason: '', suspendedBy: '' },
  })

  await audit(event, { action: 'user.unsuspend', targetType: 'user', targetId: id, targetName: user?.email || id, details: { projectsRestored: projects.count } })
  return { ok: true, projects: projects.count }
})
