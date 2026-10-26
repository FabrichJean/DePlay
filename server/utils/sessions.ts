import { clerkClient } from '@clerk/nuxt/server'
import type { H3Event } from 'h3'

// Historique des connexions. Chaque session Clerk devient une ligne AuthSession la première fois que l'application la voit passer
// (touchSession, appelée par requireSessionUser) ; Clerk complète ensuite la ligne : heure exacte de la connexion, appareil, et fin de session
// (déconnexion, expiration, révocation). Aucune tâche de fond ne parle à Clerk : la fin d'une session est lue quand l'administration
// consulte l'historique (syncSessions), et Clerk garde l'heure exacte, donc rien n'est perdu en attendant.
const WRITE_EVERY_MS = 60_000
const MAX_TRACKED = 5000
const lastWrite = new Map<string, number>()

// Clerk marque « removed » une session fermée par la déconnexion de l'utilisateur, et « ended » une session terminée par Clerk ;
// pour l'administration, les deux sont une déconnexion. « deleted » : la session n'existe plus chez Clerk (compte supprimé).
export const END_REASONS: Record<string, string> = {
  ended: 'Signed out',
  removed: 'Signed out',
  expired: 'Expired',
  revoked: 'Revoked',
  replaced: 'Replaced',
  abandoned: 'Abandoned',
  deleted: 'Deleted at Clerk',
}

// Navigateur et système d'après l'en-tête User-Agent (Clerk ne donne pas ces informations pour toutes les sessions)
export function parseAgent(agent: string): { browser: string, device: string } {
  const text = agent.slice(0, 400)
  if (!text) return { browser: '', device: '' }
  const pick = (pattern: RegExp) => pattern.exec(text)?.[1]?.split('.')[0]
  const browser = (() => {
    const edge = pick(/Edg(?:e|A|iOS)?\/(\d+)/)
    if (edge) return `Edge ${edge}`
    const opera = pick(/OPR\/(\d+)/)
    if (opera) return `Opera ${opera}`
    const firefox = pick(/(?:Firefox|FxiOS)\/(\d+)/)
    if (firefox) return `Firefox ${firefox}`
    const chrome = pick(/(?:Chrome|CriOS)\/(\d+)/)
    if (chrome) return `Chrome ${chrome}`
    const safari = pick(/Version\/(\d+)[^ ]* (?:Mobile\/\S+ )?Safari/)
    if (safari) return `Safari ${safari}`
    if (/curl\//i.test(text)) return 'curl'
    return ''
  })()
  const mobile = /Mobi|Android|iPhone|iPad/.test(text)
  const system = /Windows/.test(text) ? 'Windows' : /Android/.test(text) ? 'Android' : /iPhone|iPad|iPod/.test(text) ? 'iOS' : /Mac OS X|Macintosh/.test(text) ? 'macOS' : /CrOS/.test(text) ? 'ChromeOS' : /Linux/.test(text) ? 'Linux' : ''
  return { browser, device: [system, mobile ? 'mobile' : ''].filter(Boolean).join(' · ') }
}

// Appelée à chaque requête authentifiée par une session : au plus une écriture par minute et par session, jamais bloquante, jamais en erreur
export function touchSession(event: H3Event, auth: { userId?: string | null, sessionId?: string | null }): void {
  const userId = auth.userId
  const sessionId = auth.sessionId
  if (!userId || !sessionId || !/^sess_[A-Za-z0-9]+$/.test(sessionId)) return
  const now = Date.now()
  const last = lastWrite.get(sessionId)
  if (last && now - last < WRITE_EVERY_MS) return
  if (lastWrite.size >= MAX_TRACKED) {
    // Les plus anciennes d'abord : la table ne grandit pas sans fin
    for (const key of [...lastWrite.keys()].slice(0, MAX_TRACKED / 5)) lastWrite.delete(key)
  }
  lastWrite.set(sessionId, now)
  const ip = clientIp(event)
  const agent = parseAgent(getHeader(event, 'user-agent') ?? '')
  void record(event, userId, sessionId, ip, agent).catch((error) => {
    // L'écriture a échoué (base occupée) : la prochaine requête de cette session réessaie au lieu d'attendre une minute
    lastWrite.delete(sessionId)
    console.warn(`session record failed: ${(error as Error).message}`)
  })
}

async function record(event: H3Event, userId: string, sessionId: string, ip: string, agent: { browser: string, device: string }): Promise<void> {
  const date = new Date()
  const existing = await prisma.authSession.findUnique({ where: { id: sessionId }, select: { id: true, browser: true } })
  if (existing) {
    // Le navigateur est complété une fois (une session qui change de navigateur est une autre session)
    await prisma.authSession.update({ where: { id: sessionId }, data: { lastSeenAt: date, ip, ...(existing.browser ? {} : agent) } })
    return
  }
  try {
    await prisma.authSession.create({ data: { id: sessionId, userId, startedAt: date, firstSeenAt: date, lastSeenAt: date, ip, ...agent } })
  } catch {
    // Deux requêtes simultanées ont créé la ligne en même temps : l'autre a gagné
    return
  }
  await enrich(event, sessionId)
}

// Ce que Clerk sait de la session : début exact, appareil, lieu, état
async function enrich(event: H3Event, sessionId: string): Promise<void> {
  try {
    const session = await clerkClient(event).sessions.getSession(sessionId)
    await prisma.authSession.update({ where: { id: sessionId }, data: details(session) })
  } catch (error) {
    console.warn(`session lookup failed: ${(error as Error).message}`)
  }
}

interface ClerkSession {
  status: string
  createdAt: number
  updatedAt: number
  expireAt: number
  abandonAt: number
  lastActiveAt: number
  latestActivity?: { isMobile: boolean, city?: string, country?: string, browserName?: string, browserVersion?: string, deviceType?: string } | undefined
}

// Clerk donne l'heure exacte de la connexion ; l'appareil et le lieu seulement quand il les connaît (sinon on garde ce que l'application a vu)
function details(session: ClerkSession) {
  const activity = session.latestActivity
  const browser = [activity?.browserName, activity?.browserVersion?.split('.')[0]].filter(Boolean).join(' ').slice(0, 60)
  const device = (activity?.deviceType || (activity?.isMobile ? 'mobile' : '')).slice(0, 60)
  return {
    startedAt: new Date(session.createdAt),
    ...(browser ? { browser } : {}),
    ...(device ? { device } : {}),
    ...(activity?.city ? { city: activity.city.slice(0, 80) } : {}),
    ...(activity?.country ? { country: activity.country.slice(0, 80) } : {}),
  }
}

// Heure de fin d'une session terminée, d'après ce que Clerk indique pour chaque état
function endOf(session: ClerkSession): number {
  if (session.status === 'expired') return session.expireAt
  if (session.status === 'abandoned') return session.abandonAt
  return session.updatedAt
}

// Pour une session sans requête depuis longtemps, on regarde moins souvent : un cinquième de son inactivité, entre 30 secondes et 30 minutes
function dueEveryMs(row: { lastSeenAt: Date }): number {
  const idle = Date.now() - row.lastSeenAt.getTime()
  return Math.min(30 * 60_000, Math.max(30_000, idle / 5))
}

// Relit chez Clerk l'état des sessions encore ouvertes (celles dont la vérification est due) et note celles qui sont terminées
export async function syncSessions(event: H3Event, max = 40): Promise<number> {
  const open = await prisma.authSession.findMany({ where: { status: 'active' }, orderBy: [{ checkedAt: 'asc' }], take: 300 })
  const due = open.filter((row) => !row.checkedAt || Date.now() - row.checkedAt.getTime() >= dueEveryMs(row)).slice(0, max)
  if (!due.length) return 0
  const client = clerkClient(event)
  let ended = 0

  for (let start = 0; start < due.length; start += 5) {
    await Promise.all(due.slice(start, start + 5).map(async (row) => {
      try {
        const session = await client.sessions.getSession(row.id)
        const finished = session.status !== 'active'
        const lastActive = Math.max(row.lastSeenAt.getTime(), session.lastActiveAt || 0)
        // La fin ne peut précéder le début, ni se situer dans le futur
        const endedAt = finished ? Math.min(Date.now(), Math.max(new Date(session.createdAt).getTime(), endOf(session))) : null
        await prisma.authSession.update({
          where: { id: row.id },
          data: { ...details(session), status: session.status, lastSeenAt: new Date(lastActive), checkedAt: new Date(), endedAt: endedAt === null ? null : new Date(endedAt) },
        })
        if (finished) ended++
      } catch (error) {
        if ((error as { status?: number }).status === 404) {
          // Session supprimée chez Clerk (compte supprimé, session effacée)
          await prisma.authSession.update({ where: { id: row.id }, data: { status: 'deleted', endedAt: row.lastSeenAt, checkedAt: new Date() } })
          ended++
        } else {
          console.warn(`session check failed: ${(error as Error).message}`)
        }
      }
    }))
  }
  return ended
}

// Les sessions terminées depuis plus d'un an sont effacées ; une session « ouverte » sans aucune trace depuis 90 jours aussi (Clerk l'a fermée depuis longtemps)
export async function pruneSessions(): Promise<void> {
  const year = new Date(Date.now() - 365 * 24 * 60 * 60_000)
  const stale = new Date(Date.now() - 90 * 24 * 60 * 60_000)
  await prisma.authSession.deleteMany({ where: { OR: [{ endedAt: { lt: year } }, { status: 'active', lastSeenAt: { lt: stale } }] } })
  // Le journal brut des annonces (affichages, fermetures, clics) suit la même durée ; le résumé par compte reste avec l'annonce
  await prisma.announcementEvent.deleteMany({ where: { at: { lt: year } } })
}
