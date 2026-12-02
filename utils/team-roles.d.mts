export type MemberRole = 'viewer' | 'developer'
export type ProjectRole = MemberRole | 'owner'
export const ROLES: MemberRole[]
export const INVITE_TTL_DAYS: number
export const MAX_MEMBERS_PER_PROJECT: number
export function isMemberRole(value: unknown): value is MemberRole
export function roleAtLeast(held: ProjectRole | null | undefined, needed: ProjectRole): boolean
export function roleOn(project: { ownerId: string | null }, userId: string | null | undefined, membership?: { role: string } | null): ProjectRole | null
