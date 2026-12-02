import { clerkClient } from '@clerk/nuxt/server'
import type { User } from '@clerk/backend'
import type { H3Event } from 'h3'

// Les comptes vivent chez Clerk : la plateforme n'en garde que l'identifiant. Ce module les lit pour l'administration
// (nom, e-mail, dates de connexion), avec un petit cache pour ne pas appeler Clerk à chaque ligne affichée.
export interface UserSummary {
  id: string
  name: string
  email: string
  emailVerified: boolean
  imageUrl: string
  createdAt: string
  lastSignInAt: string | null
  lastActiveAt: string | null
  /** Bloqué chez Clerk (compte banni) ou verrouillé après trop d'échecs */
  banned: boolean
  locked: boolean
  twoFactor: boolean
  providers: string[]
}

const TTL_MS = 60_000
const cache = new Map<string, { at: number, user: UserSummary }>()

function iso(value: number | null | undefined): string | null {
  return value ? new Date(value).toISOString() : null
}

export function summarize(user: User): UserSummary {
  const primary = user.emailAddresses.find((address) => address.id === user.primaryEmailAddressId) ?? user.emailAddresses[0]
  const email = primary?.emailAddress ?? ''
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.username || email.split('@')[0] || user.id
  return {
    id: user.id,
    name,
    email,
    emailVerified: primary?.verification?.status === 'verified',
    imageUrl: user.imageUrl,
    createdAt: new Date(user.createdAt).toISOString(),
    lastSignInAt: iso(user.lastSignInAt),
    lastActiveAt: iso(user.lastActiveAt),
    banned: user.banned,
    locked: user.locked,
    twoFactor: user.twoFactorEnabled,
    providers: user.externalAccounts.map((account) => String(account.provider).replace(/^oauth_/, '')),
  }
}

function remember(user: User): UserSummary {
  const summary = summarize(user)
  cache.set(summary.id, { at: Date.now(), user: summary })
  return summary
}

export function forgetUser(userId: string): void {
  cache.delete(userId)
}

// Un compte, ou null s'il n'existe plus chez Clerk (compte supprimé : ses projets restent sur la plateforme)
export async function getUserSummary(event: H3Event, userId: string, fresh = false): Promise<UserSummary | null> {
  const hit = cache.get(userId)
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return hit.user
  try {
    return remember(await clerkClient(event).users.getUser(userId))
  } catch (error) {
    if ((error as { status?: number }).status === 404) return null
    throw error
  }
}

// Plusieurs comptes d'un coup (une requête pour ceux qui ne sont pas en cache). Les identifiants inconnus sont absents du résultat.
export async function getUserSummaries(event: H3Event, ids: string[]): Promise<Map<string, UserSummary>> {
  const result = new Map<string, UserSummary>()
  const missing: string[] = []
  for (const id of new Set(ids)) {
    const hit = cache.get(id)
    if (hit && Date.now() - hit.at < TTL_MS) result.set(id, hit.user)
    else missing.push(id)
  }
  for (let start = 0; start < missing.length; start += 100) {
    const batch = missing.slice(start, start + 100)
    try {
      const page = await clerkClient(event).users.getUserList({ userId: batch, limit: batch.length })
      for (const user of page.data) result.set(user.id, remember(user))
    } catch (error) {
      console.warn(`Clerk lookup failed: ${(error as Error).message}`)
    }
  }
  return result
}

export interface UserListQuery {
  query?: string
  limit: number
  offset: number
  orderBy: string
}

// Liste paginée des comptes Clerk
export async function listUsers(event: H3Event, params: UserListQuery): Promise<{ users: UserSummary[], total: number }> {
  const page = await clerkClient(event).users.getUserList({
    limit: params.limit,
    offset: params.offset,
    orderBy: params.orderBy as never,
    ...(params.query ? { query: params.query } : {}),
  })
  return { users: page.data.map(remember), total: page.totalCount }
}

// Bannit ou rétablit un compte chez Clerk (le compte ne peut plus se connecter du tout)
export async function setClerkBan(event: H3Event, userId: string, banned: boolean): Promise<void> {
  const users = clerkClient(event).users
  if (banned) await users.banUser(userId)
  else await users.unbanUser(userId)
  forgetUser(userId)
}

// Révoque toutes les sessions ouvertes d'un compte (déconnexion de tous ses appareils)
export async function revokeSessions(event: H3Event, userId: string): Promise<number> {
  const client = clerkClient(event)
  const sessions = await client.sessions.getSessionList({ userId, status: 'active' })
  for (const session of sessions.data) await client.sessions.revokeSession(session.id)
  return sessions.data.length
}

// Le compte qui a cette adresse e-mail (vérifiée ou non), ou null. Sert à ajouter un membre à une équipe de projet.
export async function findUserByEmail(event: H3Event, email: string): Promise<UserSummary | null> {
  const page = await clerkClient(event).users.getUserList({ emailAddress: [email], limit: 2 })
  const user = page.data[0]
  return user ? remember(user) : null
}
