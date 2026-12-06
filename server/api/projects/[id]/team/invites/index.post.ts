// Crée un lien d'invitation à usage unique : { role }. Le lien n'est montré qu'une fois (seule son empreinte est conservée).
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  await assertAccess(project, userId, 'owner')
  assertActive(project)

  const body = await readBody<{ role?: unknown }>(event).catch(() => null)
  const role = memberRoleFrom(body?.role)
  await prisma.projectInvite.deleteMany({ where: { OR: [{ expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } }, { usedAt: { lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } }] } })
  await assertRoomInTeam(project.id)

  const token = newInviteToken()
  const row = await prisma.projectInvite.create({ data: { tokenHash: hashToken(token), projectId: project.id, role, createdBy: userId, expiresAt: inviteExpiry() } })

  activity(event, { action: 'team.invite.create', targetType: 'project', targetId: project.id, targetName: project.name, details: { inviteId: row.id, role, expiresAt: row.expiresAt.toISOString() } })
  setResponseStatus(event, 201)
  return { id: row.id, role, url: inviteUrl(event, token), expiresAt: row.expiresAt.toISOString() }
})
