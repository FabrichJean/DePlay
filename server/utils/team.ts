import { randomBytes } from 'node:crypto'
import type { H3Event } from 'h3'
import { INVITE_TTL_DAYS, MAX_MEMBERS_PER_PROJECT, isMemberRole } from '../../utils/team-roles.mjs'
import type { MemberRole } from '../../utils/team-roles.mjs'

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/

export function newInviteToken(): string {
  return `dpi_${randomBytes(24).toString('base64url')}`
}

export function memberRoleFrom(value: unknown): MemberRole {
  if (!isMemberRole(value)) throw createError({ statusCode: 400, statusMessage: 'Choose a role: viewer or developer.', data: { errors: { role: 'Choose a role: viewer or developer.' } } })
  return value
}

export function emailFrom(value: unknown): string {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (!EMAIL.test(email) || email.length > 254) throw createError({ statusCode: 400, statusMessage: 'Enter a valid e-mail address.', data: { errors: { email: 'Enter a valid e-mail address.' } } })
  return email
}

// Refuse d'aller au-delà de la taille d'une équipe (membres + invitations en attente)
export async function assertRoomInTeam(projectId: string): Promise<void> {
  const [members, invites] = await Promise.all([
    prisma.projectMember.count({ where: { projectId } }),
    prisma.projectInvite.count({ where: { projectId, usedAt: null, expiresAt: { gt: new Date() } } }),
  ])
  if (members + invites >= MAX_MEMBERS_PER_PROJECT) {
    throw createError({ statusCode: 409, statusMessage: `A project can have ${MAX_MEMBERS_PER_PROJECT} members and pending invitations at most.` })
  }
}

// Ajoute un compte à l'équipe (le propriétaire n'en fait pas partie). `addedBy` : qui a donné l'accès.
export async function addMember(projectId: string, ownerId: string | null, userId: string, role: MemberRole, addedBy: string): Promise<void> {
  if (userId === ownerId) throw createError({ statusCode: 409, statusMessage: 'This account already owns the project.' })
  const existing = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } } })
  if (existing) throw createError({ statusCode: 409, statusMessage: 'This account is already in the team.' })
  await assertRoomInTeam(projectId)
  await prisma.projectMember.create({ data: { projectId, userId, role, addedBy } })
}

export function inviteExpiry(): Date {
  return new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000)
}

export function inviteUrl(event: H3Event, token: string): string {
  const origin = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin
  return `${origin}/invite/${token}`
}

export interface TeamMemberView {
  userId: string
  name: string
  email: string
  imageUrl: string
  role: MemberRole
  createdAt: string
}

// Membres d'un projet avec leur nom et leur e-mail (Clerk), les plus anciens d'abord
export async function memberViews(event: H3Event, projectId: string): Promise<TeamMemberView[]> {
  const rows = await prisma.projectMember.findMany({ where: { projectId }, orderBy: { createdAt: 'asc' } })
  const users = await getUserSummaries(event, rows.map((row) => row.userId))
  return rows.map((row) => {
    const user = users.get(row.userId)
    return {
      userId: row.userId,
      name: user?.name ?? 'Deleted account',
      email: user?.email ?? '',
      imageUrl: user?.imageUrl ?? '',
      role: row.role === 'developer' ? 'developer' : 'viewer',
      createdAt: row.createdAt.toISOString(),
    }
  })
}
