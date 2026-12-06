// Accepte une invitation : le compte connecté entre dans l'équipe du projet. Le lien ne sert qu'une fois.
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const token = getRouterParam(event, 'token') ?? ''
  const invite = token.length >= 20 && token.length <= 80 ? await prisma.projectInvite.findUnique({ where: { tokenHash: hashToken(token) } }) : null
  const project = invite ? await prisma.project.findUnique({ where: { id: invite.projectId } }) : null
  if (!invite || !project || invite.usedAt || invite.expiresAt <= new Date()) {
    throw createError({ statusCode: 404, statusMessage: 'This invitation is no longer valid. Ask for a new link.' })
  }
  if (project.ownerId === userId) throw createError({ statusCode: 409, statusMessage: 'You own this project already.' })
  const already = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId: project.id, userId } } })
  if (already) throw createError({ statusCode: 409, statusMessage: 'You are already in this team.', data: { projectId: project.id } })

  // Usage unique : seul le premier appel qui marque l'invitation comme utilisée entre dans l'équipe
  const claimed = await prisma.projectInvite.updateMany({ where: { id: invite.id, usedAt: null }, data: { usedAt: new Date(), usedBy: userId } })
  if (!claimed.count) throw createError({ statusCode: 404, statusMessage: 'This invitation is no longer valid. Ask for a new link.' })
  await prisma.projectMember.create({ data: { projectId: project.id, userId, role: invite.role === 'developer' ? 'developer' : 'viewer', addedBy: invite.createdBy } })

  activity(event, { action: 'team.invite.accept', targetType: 'project', targetId: project.id, targetName: project.name, details: { inviteId: invite.id, role: invite.role } })
  return { projectId: project.id, project: project.name, role: invite.role }
})
