// Équipe d'un projet vue par l'administration : membres et invitations en attente (jamais les liens)
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const project = await prisma.project.findUnique({ where: { id }, select: { id: true } })
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  const [members, invites] = await Promise.all([
    memberViews(event, id),
    prisma.projectInvite.findMany({ where: { projectId: id, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } }),
  ])
  return { members, invites: invites.map((row) => ({ id: row.id, role: row.role, expiresAt: row.expiresAt.toISOString(), createdAt: row.createdAt.toISOString() })) }
})
