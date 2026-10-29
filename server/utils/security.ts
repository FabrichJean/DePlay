import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { alertEvent, loadIgnoreRules, pruneSecurityEvents, recordEvent, sendDigest } from '../../worker/security-events.mjs'

// Surveillance de sécurité côté application :
//  • lecture de ce que la sentinelle du serveur (deploy/sentinel/, en root) dépose dans SENTINEL_DIR : constats, battement de cœur, bilan de durcissement ;
//  • signaux de l'application elle-même (sondage de l'administration, jetons devinés, faux webhooks), agrégés avant d'être enregistrés ;
//  • contrôles périodiques : journal d'audit, comptes utilisés depuis plusieurs endroits, sentinelle muette.
// La sentinelle écrit, l'application lit : aucun fichier de ce dossier n'est jamais écrit par l'application.

const HOUR = 3_600_000

export const sentinelDir = () => process.env.SENTINEL_DIR || '/var/lib/deplay-sentinel'

async function readJson<T>(path: string): Promise<T | null> {
  try { return JSON.parse(await readFile(path, 'utf8')) as T } catch { return null }
}

export interface Heartbeat { at: string, version: number, pid: number, host: string, startedAt: string, hash: string, seq: number, counters: Record<string, number>, collectors: Record<string, { at: string, ms: number, error: string }> }
export interface PostureReport { at: string, host: string, checks: { id: string, status: 'ok' | 'warn' | 'fail' | 'info', title: string, detail: string, fix: string }[] }

export async function readSentinel(): Promise<{ heartbeat: Heartbeat | null, posture: PostureReport | null, present: boolean }> {
  const dir = sentinelDir()
  const present = Boolean(await stat(dir).catch(() => null))
  if (!present) return { heartbeat: null, posture: null, present }
  const [heartbeat, posture] = await Promise.all([readJson<Heartbeat>(join(dir, 'heartbeat.json')), readJson<PostureReport>(join(dir, 'posture.json'))])
  return { heartbeat, posture, present }
}

// ───────────── conteneurs : de l'identifiant vu par la sentinelle au projet ─────────────

let containerCache: { at: number, names: Map<string, string> } = { at: 0, names: new Map() }

async function containerName(id: string): Promise<string> {
  if (Date.now() - containerCache.at > 30_000) {
    const result = await podman(['ps', '-a', '--no-trunc', '--format', '{{.ID}}|{{.Names}}'], 8000)
    const names = new Map<string, string>()
    if (result.code === 0) for (const line of result.stdout.split('\n')) { const [full, name] = line.split('|'); if (full && name) names.set(full.slice(0, 12), name) }
    containerCache = { at: Date.now(), names }
  }
  return containerCache.names.get(id.slice(0, 12)) ?? ''
}

/** Un constat sur un processus de conteneur : retrouve le projet (nom du conteneur « deplay-svc-<id> ») pour que l'administrateur sache qui suspendre */
async function enrich(raw: Record<string, any>): Promise<Record<string, any>> {
  const data = raw.data && typeof raw.data === 'object' ? raw.data : {}
  if (!data.containerId) return raw
  const name = await containerName(String(data.containerId))
  if (!name) return raw
  const match = /^deplay-(svc|shell|build)-(.+)$/.exec(name)
  const project = match && match[1] !== 'build' ? await prisma.project.findUnique({ where: { id: match[2] }, select: { id: true, name: true, ownerId: true } }).catch(() => null) : null
  data.container = name
  if (project) { data.projectId = project.id; data.project = project.name; data.owner = project.ownerId ?? '' }
  return {
    ...raw,
    data,
    title: project ? `${raw.title} — project “${project.name}”` : `${raw.title} — container ${name}`,
    detail: `${raw.detail}${project ? ` Project: ${project.name} (owner ${project.ownerId ?? 'unknown'}). Suspend it from Admin → Projects.` : ` Container: ${name}.`}`,
  }
}

// ───────────── lecture des constats de la sentinelle ─────────────

interface Cursor { seq: number, at: string }

async function readEvents(dir: string): Promise<Record<string, any>[]> {
  const rows: Record<string, any>[] = []
  for (const name of ['events.1.jsonl', 'events.jsonl']) {
    let text = ''
    try { text = await readFile(join(dir, name), 'utf8') } catch { continue }
    for (const line of text.split('\n')) {
      if (!line.trim()) continue
      try { const row = JSON.parse(line); if (row && typeof row.seq === 'number') rows.push(row) } catch { /* ligne partielle : relue au prochain tour */ }
    }
  }
  return rows.sort((a, b) => a.seq - b.seq)
}

let ingesting = false

/** Enregistre les nouveaux constats de la sentinelle (au plus 400 par passage), puis alerte pour les plus graves */
export async function ingestSentinel(): Promise<number> {
  if (ingesting) return 0
  ingesting = true
  try {
    const dir = sentinelDir()
    if (!(await stat(dir).catch(() => null))) return 0
    const cursor = await getSetting<Cursor>('security.cursor', { seq: 0, at: '' })
    const rows = await readEvents(dir)
    if (!rows.length) return 0
    const maxSeq = rows[rows.length - 1].seq
    // La sentinelle a repris à zéro (état effacé) : on ne relit que ce qui est plus récent que le dernier constat vu
    const reset = maxSeq < cursor.seq
    const fresh = rows.filter((row) => (reset ? Date.parse(row.at) > Date.parse(cursor.at || '1970-01-01') : row.seq > cursor.seq)).slice(0, 400)
    if (!fresh.length) {
      if (reset) await setSetting('security.cursor', { seq: maxSeq, at: cursor.at }, 'system')
      return 0
    }
    const rules = await loadIgnoreRules(prisma)
    let done = 0
    for (const row of fresh) {
      try {
        const result = await recordEvent(prisma, await enrich(row), { rules })
        if (result?.notify) await alertEvent(prisma, result.row)
        done++
      } catch (error) {
        console.warn(`security event not recorded: ${(error as Error).message}`)
      }
    }
    const last = fresh[fresh.length - 1]
    await setSetting('security.cursor', { seq: last.seq, at: String(last.at) }, 'system')
    await setSetting('security.sentinelSeen', { at: new Date().toISOString() }, 'system')
    return done
  } finally {
    ingesting = false
  }
}

// ───────────── signaux de l'application ─────────────

interface Signal { count: number, firstAt: number, lastAt: number, spec: SignalSpec }
export interface SignalSpec {
  /** Nombre d'occurrences dans la fenêtre avant d'enregistrer un constat */
  threshold: number
  windowMs: number
  severity: 'low' | 'medium' | 'high' | 'critical'
  title: string
  detail: string
  data?: Record<string, unknown>
}
const signals = new Map<string, Signal>()

/**
 * Compte un fait suspect (une requête refusée, une signature fausse…). Rien n'est écrit en base à chaque appel :
 * le constat n'existe que lorsque le seuil est atteint dans la fenêtre, puis il est regroupé par heure.
 */
export function securitySignal(kind: string, subject: string, spec: SignalSpec): void {
  const key = `${kind}|${subject}`
  const now = Date.now()
  const known = signals.get(key)
  if (!known || now - known.firstAt > spec.windowMs) { signals.set(key, { count: 1, firstAt: now, lastAt: now, spec }); return }
  known.count++
  known.lastAt = now
  known.spec = spec
  if (signals.size > 5000) signals.delete(signals.keys().next().value as string)
}

export async function flushSignals(): Promise<number> {
  const rules = await loadIgnoreRules(prisma)
  let recorded = 0
  for (const [key, signal] of [...signals.entries()]) {
    const [kind, subject] = key.split('|')
    if (signal.count >= signal.spec.threshold) {
      const result = await recordEvent(prisma, {
        source: 'app', kind, severity: signal.spec.severity, title: signal.spec.title, detail: signal.spec.detail, subject,
        fingerprint: `${kind}:${subject}:${new Date(signal.firstAt).toISOString().slice(0, 13)}`, count: signal.count, data: signal.spec.data ?? {}, at: new Date(signal.lastAt).toISOString(),
      }, { rules })
      if (result?.notify) await alertEvent(prisma, result.row)
      signals.delete(key)
      recorded++
    } else if (Date.now() - signal.firstAt > signal.spec.windowMs) signals.delete(key)
  }
  return recorded
}

// ───────────── contrôles périodiques ─────────────

let lastChain = 0

export async function runAppChecks(): Promise<void> {
  const rules = await loadIgnoreRules(prisma)
  const record = async (event: Record<string, unknown>) => {
    const result = await recordEvent(prisma, { source: 'app', count: 1, data: {}, ...event }, { rules })
    if (result?.notify) await alertEvent(prisma, result.row)
  }

  // Le journal d'audit est chaîné : une ligne modifiée ou retirée casse la chaîne
  // (toutes les 30 minutes : la vérification relit tout le journal)
  const chain = Date.now() - lastChain > 30 * 60_000 ? await verifyAuditChain() : { ok: true, brokenAt: null, reason: '', checked: 0 }
  if (Date.now() - lastChain > 30 * 60_000) lastChain = Date.now()
  if (!chain.ok) {
    await record({ kind: 'app.audit-tamper', severity: 'critical', title: 'The audit log was tampered with', detail: `The hash chain breaks at entry ${chain.brokenAt}: ${chain.reason} Someone with database access changed or deleted audit history.`, subject: String(chain.brokenAt), fingerprint: `app.audit-tamper:${chain.brokenAt}`, data: { brokenAt: chain.brokenAt, checked: chain.checked } })
  }

  // Un compte utilisé depuis plusieurs adresses ou plusieurs pays en peu de temps : session volée ou compte partagé
  const since = new Date(Date.now() - 2 * HOUR)
  const sessions = await prisma.authSession.findMany({ where: { startedAt: { gte: since } }, select: { userId: true, ip: true, country: true, startedAt: true } })
  const byUser = new Map<string, { ips: Set<string>, countries: Set<string> }>()
  for (const session of sessions) {
    const entry = byUser.get(session.userId) ?? { ips: new Set(), countries: new Set() }
    if (session.ip) entry.ips.add(session.ip)
    if (session.country) entry.countries.add(session.country)
    byUser.set(session.userId, entry)
  }
  for (const [userId, entry] of byUser) {
    const hour = new Date().toISOString().slice(0, 13)
    if (entry.countries.size >= 2) {
      await record({ kind: 'account.multi-country', severity: 'high', title: 'An account signed in from several countries within two hours', detail: `Account ${userId}: ${[...entry.countries].join(', ')} (${entry.ips.size} addresses). A person cannot travel that fast: the session may be stolen. Check Admin → Sessions, and suspend the account if needed.`, subject: userId, fingerprint: `account.multi-country:${userId}:${hour}`, data: { userId, countries: [...entry.countries], ips: [...entry.ips].slice(0, 10) } })
    } else if (entry.ips.size >= 4) {
      await record({ kind: 'account.multi-ip', severity: 'medium', title: 'An account signed in from many addresses within two hours', detail: `Account ${userId}: ${entry.ips.size} different addresses (${[...entry.ips].slice(0, 5).join(', ')}).`, subject: userId, fingerprint: `account.multi-ip:${userId}:${hour}`, data: { userId, ips: [...entry.ips].slice(0, 10) } })
    }
  }

  // La sentinelle s'est tue : sans elle, rien du serveur n'est surveillé (et un intrus commence par la couper)
  const seen = await getSetting<{ at?: string }>('security.sentinelSeen', {})
  const { heartbeat, present } = await readSentinel()
  if (seen.at && present) {
    const age = heartbeat ? Date.now() - Date.parse(heartbeat.at) : Infinity
    if (age > 4 * 60_000) {
      await record({ kind: 'sentinel.silent', severity: 'high', title: 'The security sentinel stopped reporting', detail: `${heartbeat ? `Last heartbeat ${Math.round(age / 60_000)} minutes ago.` : 'No heartbeat file.'} Nothing on the server is monitored until it runs again: check “systemctl status deplay-sentinel”. An intruder often stops the monitoring first.`, subject: 'deplay-sentinel', fingerprint: `sentinel.silent:${new Date().toISOString().slice(0, 10)}`, data: { lastHeartbeat: heartbeat?.at ?? null } })
    }
  }
}

export async function securityMaintenance(): Promise<void> {
  await pruneSecurityEvents(prisma)
}

export async function securityDigest(): Promise<number> {
  return sendDigest(prisma)
}

/** Alerte immédiate pour un constat que l'application vient de créer elle-même (analyse de contenu par exemple) */
export { recordEvent, alertEvent, loadIgnoreRules }
