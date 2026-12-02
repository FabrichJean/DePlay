// Attribue un compte à un projet : { email | userId, role }. Décision d'administration, tracée dans le journal d'audit.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const body = await adminBody(event)
  const role = memberRoleFrom(body.role)

  const project = await prisma.project.findUnique({ where: { id } })
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })

  const target = body.userId ? text(body.userId, 'userId', { max: 64 }) : ''
  let user = null
  if (target) {
    if (!/^[A-Za-z0-9_-]+$/.test(target)) throw createError({ statusCode: 400, statusMessage: 'Invalid account identifier.' })
    user = await getUserSummary(event, target, true).catch(() => null)
  } else {
    user = await findUserByEmail(event, emailFrom(body.email)).catch(() => null)
  }
  if (!user) throw createError({ statusCode: 404, statusMessage: 'No account matches.' })

  await addMember(project.id, project.ownerId, user.id, role, event.context.admin!.userId)
  await audit(event, { action: 'project.member-add', targetType: 'project', targetId: id, targetName: project.name, details: { member: user.id, email: user.email, role } })
  setResponseStatus(event, 201)
  return { member: { userId: user.id, name: user.name, email: user.email, imageUrl: user.imageUrl, role, createdAt: new Date().toISOString() } }
})
