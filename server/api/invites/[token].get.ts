// Ce que la page d'invitation montre avant d'accepter. Sans connexion : le jeton est le secret.
// Un lien inconnu, utilisé ou expiré donne la même réponse, pour ne rien apprendre à qui devine.
export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token') ?? ''
  const invite = token.length >= 20 && token.length <= 80 ? await prisma.projectInvite.findUnique({ where: { tokenHash: hashToken(token) } }) : null
  const project = invite && !invite.usedAt && invite.expiresAt > new Date()
    ? await prisma.project.findUnique({ where: { id: invite.projectId }, select: { name: true, type: true } })
    : null
  if (!invite || !project) throw createError({ statusCode: 404, statusMessage: 'This invitation is no longer valid. Ask for a new link.' })

  const inviter = await getUserSummary(event, invite.createdBy).catch(() => null)
  return { project: project.name, type: project.type, role: invite.role, invitedBy: inviter?.name ?? '', expiresAt: invite.expiresAt.toISOString() }
})
