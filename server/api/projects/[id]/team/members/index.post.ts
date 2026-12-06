// Ajoute un compte Deplay existant à l'équipe, par son adresse e-mail : { email, role: 'viewer' | 'developer' }. Réservé au propriétaire.
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  await assertAccess(project, userId, 'owner')
  assertActive(project)

  const body = await readBody<{ email?: unknown, role?: unknown }>(event).catch(() => null)
  const email = emailFrom(body?.email)
  const role = memberRoleFrom(body?.role)

  const user = await findUserByEmail(event, email).catch(() => null)
  if (!user) {
    throw createError({ statusCode: 404, statusMessage: 'No Deplay account uses this e-mail. Send an invitation link instead: the person can create an account from it.', data: { errors: { email: 'No Deplay account uses this e-mail. Send an invitation link instead.' } } })
  }
  await addMember(project.id, project.ownerId, user.id, role, userId)

  activity(event, { action: 'team.member.add', targetType: 'project', targetId: project.id, targetName: project.name, details: { member: user.id, role } })
  setResponseStatus(event, 201)
  return { member: { userId: user.id, name: user.name, email: user.email, imageUrl: user.imageUrl, role, createdAt: new Date().toISOString() } }
})
