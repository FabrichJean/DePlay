import { roleAtLeast, roleOn } from '../../utils/team-roles.mjs'
import type { ProjectRole } from '../../utils/team-roles.mjs'

// Droits d'un compte sur un projet (voir utils/team-roles.mjs). Sans accès, le projet est traité comme inexistant (404) :
// on ne révèle pas qu'il existe.
export async function projectRole(project: { id: string, ownerId: string | null }, userId: string): Promise<ProjectRole | null> {
  if (project.ownerId === userId) return 'owner'
  const membership = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId: project.id, userId } }, select: { role: true } })
  return roleOn(project, userId, membership)
}

// Refuse (404) sans accès, et (403) si le rôle ne suffit pas pour l'action. Renvoie le rôle.
export async function assertAccess(project: { id: string, ownerId: string | null }, userId: string, needed: ProjectRole): Promise<ProjectRole> {
  const role = await projectRole(project, userId)
  if (!role) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  if (!roleAtLeast(role, needed)) {
    throw createError({
      statusCode: 403,
      statusMessage: needed === 'owner' ? 'Only the owner of the project can do this.' : 'Your role on this project does not allow this. Ask the owner for the developer role.',
      data: { code: 'role' },
    })
  }
  return role
}

// Identifiants des projets d'un compte : les siens et ceux où il est membre, avec son rôle
export async function accessibleProjects(userId: string): Promise<Map<string, ProjectRole>> {
  const [owned, memberships] = await Promise.all([
    prisma.project.findMany({ where: { ownerId: userId }, select: { id: true } }),
    prisma.projectMember.findMany({ where: { userId }, select: { projectId: true, role: true } }),
  ])
  const roles = new Map<string, ProjectRole>()
  for (const row of memberships) roles.set(row.projectId, row.role === 'developer' ? 'developer' : 'viewer')
  for (const row of owned) roles.set(row.id, 'owner')
  return roles
}

// Retire un compte de toutes les équipes, et les invitations qu'il avait créées (suppression du compte)
export async function forgetAccountTeams(userId: string): Promise<void> {
  await prisma.projectMember.deleteMany({ where: { userId } })
  await prisma.projectInvite.deleteMany({ where: { createdBy: userId, usedAt: null } })
}
