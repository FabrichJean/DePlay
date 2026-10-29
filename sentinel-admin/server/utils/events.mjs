// Logique pure de validation et de fusion des constats de sécurité (même forme que worker/security-events.mjs côté
// Deplay, copiée ici volontairement plutôt qu'importée : sentinel-admin doit rester un dépôt séparé, qui continue de
// fonctionner même si le code de Deplay disparaît). Testé seul (tests/events.test.mjs), sans accès au système.
export const RANK = { info: 0, low: 1, medium: 2, high: 3, critical: 4 }
const SOURCES = new Set(['host', 'web', 'app', 'content', 'container', 'honeypot'])
const KIND = /^[a-z0-9][a-z0-9._-]{1,59}$/
const clip = (value, length) => String(value ?? '').slice(0, length)
const HOUR = 3_600_000

/** Valide et nettoie un constat lu depuis events.jsonl (écrit par la sentinelle, root) : rien n'est cru sur parole */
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

/**
 * Calcule les champs à écrire pour un constat, qu'il soit nouveau ou déjà connu (même règle que Deplay : le compteur
 * augmente, la gravité ne baisse jamais, un constat résolu qui se répète plus de deux heures après se rouvre).
 * `existing` est la ligne actuelle de la base (ou null) ; renvoie { fields, created, reopened }.
 */
export function mergeEvent(existing, event, now = new Date()) {
  if (!existing) {
    return {
      created: true, reopened: false,
      fields: { source: event.source, kind: event.kind, severity: event.severity, title: event.title, detail: event.detail, subject: event.subject, fingerprint: event.fingerprint, status: 'open', count: event.count, firstSeenAt: event.at, lastSeenAt: event.at, data: event.data },
    }
  }
  const reopened = existing.status === 'resolved' && now.getTime() - existing.lastSeenAt.getTime() > 2 * HOUR
  const severity = RANK[event.severity] > RANK[existing.severity] ? event.severity : existing.severity
  const status = reopened ? 'open' : existing.status
  return {
    created: false, reopened,
    fields: {
      count: existing.count + event.count,
      lastSeenAt: event.at > existing.lastSeenAt ? event.at : now,
      severity, title: event.title, detail: event.detail, data: event.data, status,
      ...(reopened ? { handledBy: '', handledAt: null } : {}),
    },
  }
}

/** Une règle « ignorer » vise un type de constat, et un sujet précis ou tous */
export const isIgnored = (rules, event) => rules.some((rule) => rule.kind === event.kind && (!rule.subject || rule.subject === event.subject))
