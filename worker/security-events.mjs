// Détections de sécurité : enregistrement, regroupement et alertes. Module partagé par l'application et le worker (comme notify.mjs) :
// il reçoit le client Prisma en paramètre. Les constats viennent de la sentinelle du serveur (deploy/sentinel/), des contrôles de
// l'application (server/utils/security.ts) et de l'analyse du contenu publié (worker/content-scan.mjs).
import { hostname } from 'node:os'
import { notifyPlatform } from './notify.mjs'
import { appUrl as platformAppUrl } from '../utils/platform-urls.mjs'

export const RANK = { info: 0, low: 1, medium: 2, high: 3, critical: 4 }
export const SOURCES = new Set(['host', 'web', 'app', 'content', 'container'])
export const STATUSES = new Set(['open', 'acknowledged', 'resolved', 'ignored'])

const KIND = /^[a-z0-9][a-z0-9._-]{1,59}$/
const clip = (value, length) => String(value ?? '').slice(0, length)
const HOUR = 3_600_000

/** Valide et nettoie un constat reçu d'une source (la sentinelle écrit des fichiers : rien n'est cru sur parole) */
export function sanitizeEvent(raw) {
  if (!raw || typeof raw !== 'object') return null
  const severity = String(raw.severity)
  const source = String(raw.source)
  const kind = String(raw.kind)
  if (!(severity in RANK) || !SOURCES.has(source) || !KIND.test(kind)) return null
  const fingerprint = clip(raw.fingerprint, 240).trim()
  if (!fingerprint) return null
  let data = '{}'
  try { data = JSON.stringify(raw.data && typeof raw.data === 'object' ? raw.data : {}).slice(0, 4000) } catch { data = '{}' }
  if (!data.endsWith('}')) data = '{}'
  const at = raw.at && !Number.isNaN(Date.parse(raw.at)) ? new Date(raw.at) : new Date()
  return {
    source, kind, severity,
    title: clip(raw.title, 200) || kind,
    detail: clip(raw.detail, 1500),
    subject: clip(raw.subject, 200),
    fingerprint,
    count: Math.min(100_000, Math.max(1, Math.floor(Number(raw.count) || 1))),
    data,
    at: at.getTime() > Date.now() + 5 * 60_000 ? new Date() : at,
  }
}

// ───────────── constats ignorés ─────────────

export async function loadIgnoreRules(prisma) {
  try {
    const row = await prisma.platformSetting.findUnique({ where: { key: 'security.ignore' } })
    const parsed = row ? JSON.parse(row.value) : {}
    return Array.isArray(parsed.rules) ? parsed.rules.filter((rule) => rule && typeof rule.kind === 'string') : []
  } catch {
    return []
  }
}

export async function saveIgnoreRules(prisma, rules, by) {
  const value = JSON.stringify({ rules: rules.slice(-300) })
  await prisma.platformSetting.upsert({ where: { key: 'security.ignore' }, create: { key: 'security.ignore', value, updatedBy: by }, update: { value, updatedBy: by } })
}

/** Une règle « ignorer » vise un type de constat, et un sujet précis (adresse, fichier, projet) ou tous */
export const isIgnored = (rules, event) => rules.some((rule) => rule.kind === event.kind && (!rule.subject || rule.subject === event.subject))

// ───────────── enregistrement ─────────────

/**
 * Enregistre un constat. Un même fait (empreinte) se regroupe : le compteur augmente, la gravité ne baisse jamais,
 * et un constat résolu qui se répète plus de deux heures après est rouvert.
 * Renvoie { row, created, reopened, escalated, notify } : `notify` dit si l'administrateur doit être prévenu maintenant.
 */
export async function recordEvent(prisma, raw, { rules = [] } = {}) {
  const event = sanitizeEvent(raw)
  if (!event) return null
  const now = new Date()
  const existing = await prisma.securityEvent.findUnique({ where: { fingerprint: event.fingerprint } })
  if (!existing) {
    const ignored = isIgnored(rules, event)
    const row = await prisma.securityEvent.create({
      data: { source: event.source, kind: event.kind, severity: event.severity, title: event.title, detail: event.detail, subject: event.subject, fingerprint: event.fingerprint, status: ignored ? 'ignored' : 'open', count: event.count, firstSeenAt: event.at, lastSeenAt: event.at, data: event.data },
    })
    return { row, created: true, reopened: false, escalated: false, notify: !ignored && RANK[event.severity] >= RANK.high }
  }
  const reopened = existing.status === 'resolved' && now.getTime() - existing.lastSeenAt.getTime() > 2 * HOUR
  const severity = RANK[event.severity] > RANK[existing.severity] ? event.severity : existing.severity
  const escalated = severity !== existing.severity
  const status = reopened ? 'open' : existing.status
  const row = await prisma.securityEvent.update({
    where: { id: existing.id },
    data: {
      count: { increment: event.count }, lastSeenAt: event.at > existing.lastSeenAt ? event.at : now, severity, title: event.title, detail: event.detail, data: event.data, status,
      ...(reopened ? { handledBy: '', handledAt: null, notifiedAt: null } : {}),
    },
  })
  // Alerte : un constat rouvert, ou qui vient de passer en « high » ; un constat déjà signalé ne l'est pas deux fois
  const notify = status === 'open' && RANK[severity] >= RANK.high && (reopened || (escalated && RANK[existing.severity] < RANK.high))
  return { row, created: false, reopened, escalated, notify }
}

// ───────────── alertes ─────────────

const sentAt = []
const MAX_ALERTS_PER_HOUR = 12
let suppressed = 0

const appUrl = () => platformAppUrl()

/** Prévient l'administrateur (e-mail et / ou webhook configurés). Au plus 12 alertes par heure : le reste attend le résumé. */
export async function alertEvent(prisma, row) {
  const now = Date.now()
  while (sentAt.length && now - sentAt[0] > HOUR) sentAt.shift()
  if (sentAt.length >= MAX_ALERTS_PER_HOUR) { suppressed++; return false }
  const label = row.severity === 'critical' ? 'CRITICAL' : 'High'
  const body = [row.detail, row.subject ? `Concerned: ${row.subject}` : '', row.count > 1 ? `Seen ${row.count} times.` : '', `Server: ${hostname()}`, `${appUrl()}/admin/threats`].filter(Boolean).join('\n')
  const ok = await notifyPlatform(prisma, `security.${row.kind}`, { level: 'danger', title: `[${label}] ${row.title}`, body, link: '/admin/threats' })
  if (ok) {
    sentAt.push(now)
    await prisma.securityEvent.update({ where: { id: row.id }, data: { notifiedAt: new Date() } }).catch(() => {})
  }
  return ok
}

/** Résumé des détections moyennes (et des alertes retenues) : une seule notification, toutes les 6 heures */
export async function sendDigest(prisma, { since = new Date(Date.now() - 6 * HOUR) } = {}) {
  const rows = await prisma.securityEvent.findMany({
    where: { status: 'open', notifiedAt: null, severity: { in: ['medium', 'high', 'critical'] }, lastSeenAt: { gte: since } },
    orderBy: [{ lastSeenAt: 'desc' }],
    take: 40,
  })
  if (!rows.length) return 0
  rows.sort((a, b) => RANK[b.severity] - RANK[a.severity])
  const lines = rows.slice(0, 25).map((row) => `• [${row.severity}] ${row.title}${row.count > 1 ? ` (×${row.count})` : ''}`)
  const body = `${rows.length} detection${rows.length > 1 ? 's' : ''} in the last hours need a look${suppressed ? ` (${suppressed} alert${suppressed > 1 ? 's' : ''} were held back to avoid flooding you)` : ''}:\n${lines.join('\n')}\n${appUrl()}/admin/threats`
  suppressed = 0
  const ok = await notifyPlatform(prisma, 'security.digest', { level: 'warning', title: `Security summary (${hostname()}): ${rows.length} to review`, body, link: '/admin/threats' })
  if (ok) await prisma.securityEvent.updateMany({ where: { id: { in: rows.map((row) => row.id) } }, data: { notifiedAt: new Date() } })
  return ok ? rows.length : 0
}

/** Supprime les constats traités après 90 jours, les autres après 180 jours */
export async function pruneSecurityEvents(prisma) {
  const day = 24 * HOUR
  await prisma.securityEvent.deleteMany({ where: { status: { in: ['resolved', 'ignored'] }, lastSeenAt: { lt: new Date(Date.now() - 90 * day) } } })
  await prisma.securityEvent.deleteMany({ where: { lastSeenAt: { lt: new Date(Date.now() - 180 * day) } } })
}
