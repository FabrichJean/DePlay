// Change le rôle d'un membre : { role }. Réservé au propriétaire.
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const id = getRouterParam(event, 'id')
  const member = getRouterParam(event, 'userId')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  await assertAccess(project, userId, 'owner')

  const body = await readBody<{ role?: unknown }>(event).catch(() => null)
  const role = memberRoleFrom(body?.role)
  const result = await prisma.projectMember.updateMany({ where: { projectId: project.id, userId: member }, data: { role } })
  if (!result.count) throw createError({ statusCode: 404, statusMessage: 'This account is not in the team.' })
  return { ok: true, role }
})
