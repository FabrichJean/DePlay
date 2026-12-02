// Annule une invitation en attente : le lien cesse de fonctionner
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  await assertAccess(project, userId, 'owner')

  const result = await prisma.projectInvite.deleteMany({ where: { id: getRouterParam(event, 'inviteId'), projectId: project.id, usedAt: null } })
  if (!result.count) throw createError({ statusCode: 404, statusMessage: 'Invitation not found' })
  return { ok: true }
})
