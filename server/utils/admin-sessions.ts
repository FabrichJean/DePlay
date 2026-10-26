import { clerkClient } from '@clerk/nuxt/server'
import type { AuthSession, Prisma } from '@prisma/client'
import type { H3Event } from 'h3'

// Filtres et mise en forme de l'historique des connexions (page « Sign-ins and sessions » de l'audit)
export interface SessionUser { id: string, name: string, email: string, imageUrl: string }

export const SESSION_STATES = ['all', 'active', 'ended'] as const
const ONLINE_MS = 5 * 60_000

function dateParam(event: H3Event, name: string): Date | undefined {
  const value = queryText(event, name, 40)
  if (!value) return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date
}

export function sessionRange(event: H3Event): { from?: Date, to?: Date } {
  return { from: dateParam(event, 'from'), to: dateParam(event, 'to') }
}

// Recherche : une adresse, un navigateur, un lieu, un identifiant, ou le nom / l'e-mail d'un compte (cherché chez Clerk)
// `range` : « start » garde les sessions commencées dans la période ; « either », celles qui ont commencé OU fini dans la période (pour la suite d'événements)
export async function sessionsWhere(event: H3Event, range: 'start' | 'either' = 'start'): Promise<Prisma.AuthSessionWhereInput> {
  const state = queryChoice(event, 'state', SESSION_STATES, 'all')
  const q = queryText(event, 'q', 80)
  const user = queryText(event, 'user', 64)
  const { from, to } = sessionRange(event)
  const and: Prisma.AuthSessionWhereInput[] = []

  if (state === 'active') and.push({ status: 'active' })
  if (state === 'ended') and.push({ status: { not: 'active' } })
  if (user && /^[A-Za-z0-9_-]+$/.test(user)) and.push({ userId: user })
  if (from || to) {
    const within = (field: 'startedAt' | 'endedAt'): Prisma.AuthSessionWhereInput => ({ [field]: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } })
    and.push(range === 'either' ? { OR: [within('startedAt'), within('endedAt')] } : within('startedAt'))
  }
  if (q) {
    let ids: string[] = []
    try {
      ids = (await clerkClient(event).users.getUserList({ query: q, limit: 20 })).data.map((item) => item.id)
    } catch (error) {
      console.warn(`Clerk search failed: ${(error as Error).message}`)
    }
    and.push({ OR: [
      ...(ids.length ? [{ userId: { in: ids } }] : []),
      { id: { contains: q } },
      { userId: { contains: q } },
      { ip: { contains: q } },
      { browser: { contains: q } },
      { city: { contains: q } },
      { country: { contains: q } },
    ] })
  }
  return and.length ? { AND: and } : {}
}

export function sessionView(row: AuthSession, users: Map<string, SessionUser>) {
  const now = Date.now()
  const open = row.status === 'active'
  const end = row.endedAt ? row.endedAt.getTime() : null
  return {
    id: row.id,
    userId: row.userId,
    user: users.get(row.userId) ?? null,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
    lastSeenAt: row.lastSeenAt.toISOString(),
    status: row.status,
    reason: open ? '' : END_REASONS[row.status] ?? row.status,
    // Une session terminée dure de la connexion à sa fin ; une session ouverte, de la connexion à maintenant
    durationMs: Math.max(0, (end ?? now) - row.startedAt.getTime()),
    online: open && now - row.lastSeenAt.getTime() < ONLINE_MS,
    ip: row.ip,
    browser: row.browser,
    device: row.device,
    place: [row.city, row.country].filter(Boolean).join(', '),
  }
}

export type SessionRow = ReturnType<typeof sessionView>

export async function sessionUsers(event: H3Event, ids: string[]): Promise<Map<string, SessionUser>> {
  const summaries = await getUserSummaries(event, ids)
  return new Map([...summaries].map(([id, user]) => [id, { id, name: user.name, email: user.email, imageUrl: user.imageUrl }]))
}
