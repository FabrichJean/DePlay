// Ménage quotidien : garde l'historique longtemps (c'est le but de cette app), mais pas indéfiniment.
import { prisma } from './db'

const DAY = 24 * 3_600_000
const EVENT_RESOLVED_DAYS = Number(process.env.SENTINEL_ADMIN_KEEP_RESOLVED_DAYS || 90)
const EVENT_MAX_DAYS = Number(process.env.SENTINEL_ADMIN_KEEP_EVENTS_DAYS || 180)
const HONEYPOT_MAX_DAYS = Number(process.env.SENTINEL_ADMIN_KEEP_HONEYPOT_DAYS || 365)
const POSTURE_MAX_DAYS = Number(process.env.SENTINEL_ADMIN_KEEP_POSTURE_DAYS || 365)
const ACTION_MAX_DAYS = Number(process.env.SENTINEL_ADMIN_KEEP_ACTIONS_DAYS || 365)

export async function pruneOld() {
  await prisma.sentinelEvent.deleteMany({ where: { status: { in: ['resolved', 'ignored'] }, lastSeenAt: { lt: new Date(Date.now() - EVENT_RESOLVED_DAYS * DAY) } } })
  await prisma.sentinelEvent.deleteMany({ where: { lastSeenAt: { lt: new Date(Date.now() - EVENT_MAX_DAYS * DAY) } } })
  // Les commandes se suppriment avec leur session (onDelete: Cascade)
  await prisma.honeypotSession.deleteMany({ where: { startedAt: { lt: new Date(Date.now() - HONEYPOT_MAX_DAYS * DAY) } } })
  await prisma.postureSnapshot.deleteMany({ where: { at: { lt: new Date(Date.now() - POSTURE_MAX_DAYS * DAY) } } })
  await prisma.adminAction.deleteMany({ where: { at: { lt: new Date(Date.now() - ACTION_MAX_DAYS * DAY) } } })
}
