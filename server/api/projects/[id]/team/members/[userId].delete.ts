// Retire un membre (le propriétaire), ou quitte l'équipe (un membre qui se retire lui-même)
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const id = getRouterParam(event, 'id')
  const member = getRouterParam(event, 'userId')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  await assertAccess(project, userId, member === userId ? 'viewer' : 'owner')

  const result = await prisma.projectMember.deleteMany({ where: { projectId: project.id, userId: member } })
  if (!result.count) throw createError({ statusCode: 404, statusMessage: 'This account is not in the team.' })
  activity(event, { action: member === userId ? 'team.leave' : 'team.member.remove', targetType: 'project', targetId: project.id, targetName: project.name, details: { member } })
  return { ok: true }
})
