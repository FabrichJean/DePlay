import type { H3Event } from 'h3'

// Journal d'activité de la plateforme (table ActivityLog), conservé sans limite de durée.
// Deux sources : le middleware activity.ts (chaque requête) et activity() pour les événements métier détaillés.
// Les lignes sont écrites par lots : une requête n'attend jamais la base, et SQLite reçoit peu d'écritures concurrentes.
export interface ActivityEntry {
  /** Ex. « project.create », « token.create » */
  action: string
  targetType?: string
  targetId?: string
  targetName?: string
  /** Paramètres utiles et résultat. Les clés qui ressemblent à un secret sont masquées, mais n'y mettez jamais de secret. */
  details?: Record<string, unknown>
}

interface ActivityRow {
  createdAt: Date
  userId: string
  via: string
  tokenName: string
  kind: string
  action: string
  method: string
  path: string
  status: number
  durationMs: number
  targetType: string
  targetId: string
  targetName: string
  details: string
  ip: string
  userAgent: string
}

const MAX_DETAILS = 4000
const FLUSH_EVERY_MS = 2000
const FLUSH_AT = 200
// Au-delà, on abandonne les plus anciennes lignes en attente plutôt que de saturer la mémoire si la base ne répond plus
const MAX_PENDING = 20_000
const SECRET_KEY = /pass|secret|token|key|auth|cookie|credential|session|bearer|signature|private/i

let pending: ActivityRow[] = []
let timer: ReturnType<typeof setTimeout> | undefined
let flushing = false

// Masque tout ce qui ressemble à un secret, récursivement, et borne la taille
export function redact(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value
  if (typeof value === 'string') return value.length > 300 ? `${value.slice(0, 300)}…` : value
  if (typeof value !== 'object') return value
  if (depth > 4) return '[…]'
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => redact(item, depth + 1))
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).slice(0, 50).map(([key, item]) => [key, SECRET_KEY.test(key) ? '[hidden]' : redact(item, depth + 1)]),
  )
}

export function actorOf(event: H3Event): { userId: string, via: string, tokenName: string } {
  const token = event.context.apiToken
  if (token) return { userId: token.userId, via: 'token', tokenName: token.name }
  try {
    const userId = event.context.auth?.()?.userId
    if (userId) return { userId, via: 'session', tokenName: '' }
  } catch {
    // Session illisible : visiteur anonyme
  }
  return { userId: '', via: 'anonymous', tokenName: '' }
}

export function pushActivity(row: Partial<ActivityRow> & { action: string }): void {
  pending.push({
    createdAt: new Date(),
    userId: '',
    via: 'anonymous',
    tokenName: '',
    kind: 'request',
    method: '',
    path: '',
    status: 0,
    durationMs: 0,
    targetType: '',
    targetId: '',
    targetName: '',
    details: '{}',
    ip: '',
    userAgent: '',
    ...row,
  })
  if (pending.length > MAX_PENDING) pending = pending.slice(-MAX_PENDING)
  if (pending.length >= FLUSH_AT) void flushActivity()
  else if (!timer) {
    timer = setTimeout(() => { void flushActivity() }, FLUSH_EVERY_MS)
    timer.unref?.()
  }
}

export async function flushActivity(): Promise<void> {
  if (timer) { clearTimeout(timer); timer = undefined }
  if (flushing || !pending.length) return
  flushing = true
  const batch = pending
  pending = []
  try {
    await prisma.activityLog.createMany({ data: batch })
  } catch (error) {
    // La base n'a pas répondu : on remet le lot en tête de file pour le prochain essai
    pending = [...batch, ...pending].slice(-MAX_PENDING)
    console.warn(`activity log write failed (${batch.length} rows kept): ${(error as Error).message}`)
    timer = setTimeout(() => { void flushActivity() }, 10_000)
    timer.unref?.()
  } finally {
    flushing = false
  }
}

// Événement métier : qui a fait quoi, sur quelle ressource, depuis où. Ne bloque ni ne fait échouer la requête.
export function activity(event: H3Event, entry: ActivityEntry): void {
  const actor = actorOf(event)
  pushActivity({
    ...actor,
    kind: 'event',
    action: entry.action,
    method: event.method,
    path: event.path.split('?')[0].slice(0, 300),
    targetType: entry.targetType ?? '',
    targetId: entry.targetId ?? '',
    targetName: (entry.targetName ?? '').slice(0, 200),
    details: JSON.stringify(redact(entry.details ?? {})).slice(0, MAX_DETAILS),
    ip: clientIp(event),
    userAgent: (getHeader(event, 'user-agent') ?? '').slice(0, 300),
  })
}
