import type { SessionUser } from './admin-sessions'
import { clerkClient } from '@clerk/nuxt/server'
import type { AnnouncementView, Prisma } from '@prisma/client'
import type { H3Event } from 'h3'

// Historique d'une annonce : qui l'a vue, quand, combien de fois, et ce qu'il en a fait
export const VIEW_FILTERS = ['all', 'clicked', 'closed', 'none'] as const

export async function viewsWhere(event: H3Event, announcementId: string): Promise<Prisma.AnnouncementViewWhereInput> {
  const filter = queryChoice(event, 'filter', VIEW_FILTERS, 'all')
  const q = queryText(event, 'q', 80)
  const and: Prisma.AnnouncementViewWhereInput[] = [{ announcementId }]
  if (filter === 'clicked') and.push({ clickedAt: { not: null } })
  if (filter === 'closed') and.push({ closedAt: { not: null }, clickedAt: null })
  if (filter === 'none') and.push({ closedAt: null, clickedAt: null })
  if (q) {
    let ids: string[] = []
    try {
      ids = (await clerkClient(event).users.getUserList({ query: q, limit: 20 })).data.map((item) => item.id)
    } catch (error) {
      console.warn(`Clerk search failed: ${(error as Error).message}`)
    }
    and.push({ OR: [{ userId: { contains: q } }, ...(ids.length ? [{ userId: { in: ids } }] : [])] })
  }
  return { AND: and }
}

export function outcomeOf(view: Pick<AnnouncementView, 'closedAt' | 'clickedAt'>): 'clicked' | 'closed' | 'none' {
  return view.clickedAt ? 'clicked' : view.closedAt ? 'closed' : 'none'
}

export function historyView(row: AnnouncementView, users: Map<string, SessionUser>) {
  return {
    id: row.id,
    userId: row.userId,
    user: users.get(row.userId) ?? null,
    firstViewedAt: row.firstViewedAt.toISOString(),
    lastViewedAt: row.lastViewedAt.toISOString(),
    views: row.views,
    outcome: outcomeOf(row),
    closedAt: row.closedAt?.toISOString() ?? null,
    clickedAt: row.clickedAt?.toISOString() ?? null,
    closeVia: row.closeVia,
    actionMs: row.actionMs,
    slidesSeen: row.slidesSeen,
  }
}
