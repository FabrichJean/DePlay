import { MAX_MEMBERS_PER_PROJECT } from '../../../../utils/team-roles.mjs'

// L'équipe d'un projet : propriétaire, membres, et (pour le propriétaire seulement) les invitations en attente
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  const role = await assertAccess(project, userId, 'viewer')

  const [owner, members, invites] = await Promise.all([
    project.ownerId ? getUserSummary(event, project.ownerId).catch(() => null) : null,
    memberViews(event, project.id),
    role === 'owner'
      ? prisma.projectInvite.findMany({ where: { projectId: project.id, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } })
      : [],
  ])

  return {
    role,
    max: MAX_MEMBERS_PER_PROJECT,
    owner: { name: owner?.name ?? 'Owner', email: owner?.email ?? '', imageUrl: owner?.imageUrl ?? '' },
    members,
    invites: invites.map((row) => ({ id: row.id, role: row.role, expiresAt: row.expiresAt.toISOString(), createdAt: row.createdAt.toISOString() })),
  }
})
