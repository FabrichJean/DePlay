// Retire un membre d'un projet (administration)
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const member = idParam(event, 'userId')
  const project = await prisma.project.findUnique({ where: { id }, select: { name: true } })
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })

  const result = await prisma.projectMember.deleteMany({ where: { projectId: id, userId: member } })
  if (!result.count) throw createError({ statusCode: 404, statusMessage: 'This account is not in the team.' })
  await audit(event, { action: 'project.member-remove', targetType: 'project', targetId: id, targetName: project.name, details: { member } })
  return { ok: true }
})
