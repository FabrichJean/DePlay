// Boucle d'ingestion : lit les fichiers bruts écrits en root par la sentinelle et le honeypot (jamais par Deplay),
// et les transforme en lignes de base de données. C'est la seule partie qui touche Prisma ; le reste (events.mjs,
// honeypot.mjs ici) est pur et testé séparément.
import { prisma } from './db'
import { sanitizeEvent, mergeEvent, isIgnored } from './events.mjs'
import { parseHoneypotLines } from './honeypot.mjs'
import { readNewLines } from './tail'

const SENTINEL_DIR = process.env.SENTINEL_DIR || '/var/lib/deplay-sentinel'
const HONEYPOT_DIR = process.env.HONEYPOT_DIR || '/var/lib/deplay-honeypot'

async function loadIgnoreRules() {
  const rows = await prisma.ignoreRule.findMany()
  return rows.map((r) => ({ kind: r.kind, subject: r.subject }))
}

/** events.jsonl (et sa seule sauvegarde events.1.jsonl, lue une fois) → table SentinelEvent */
export async function ingestSentinelEvents() {
  const rules = await loadIgnoreRules()
  for (const name of ['events.1.jsonl', 'events.jsonl']) {
    const lines = await readNewLines(`${SENTINEL_DIR}/${name}`)
    for (const line of lines) {
      let raw: unknown
      try { raw = JSON.parse(line) } catch { continue }
      const sanitized = sanitizeEvent(raw)
      if (!sanitized) continue
      const existing = await prisma.sentinelEvent.findUnique({ where: { fingerprint: sanitized.fingerprint } })
      const { fields, created } = mergeEvent(existing, sanitized)
      if (created && isIgnored(rules, sanitized)) (fields as Record<string, unknown>).status = 'ignored'
      await prisma.sentinelEvent.upsert({
        where: { fingerprint: sanitized.fingerprint },
        create: fields as any,
        update: fields as any,
      })
    }
  }
}

/** sessions.jsonl (et sessions.1.jsonl) → HoneypotSession + HoneypotCommand, transcription complète */
export async function ingestHoneypot() {
  for (const name of ['sessions.1.jsonl', 'sessions.jsonl']) {
    const lines = await readNewLines(`${HONEYPOT_DIR}/${name}`)
    const actions = parseHoneypotLines(lines)
    for (const action of actions) {
      if (action.type === 'start') {
        await prisma.honeypotSession.upsert({
          where: { sessionId: action.sessionId },
          create: { sessionId: action.sessionId, ip: action.ip, clientBanner: action.clientBanner, startedAt: action.at, status: 'active' },
          update: {},
        })
      } else if (action.type === 'auth') {
        const session = await prisma.honeypotSession.findUnique({ where: { sessionId: action.sessionId } })
        if (!session) continue
        let passwords: string[] = []
        try { passwords = JSON.parse(session.passwords) } catch { passwords = [] }
        if (action.password && !passwords.includes(action.password)) passwords.push(action.password)
        await prisma.honeypotSession.update({
          where: { sessionId: action.sessionId },
          data: { user: action.user || session.user, authTries: Math.max(session.authTries, action.tries), passwords: JSON.stringify(passwords.slice(0, 50)) },
        })
      } else if (action.type === 'command') {
        const session = await prisma.honeypotSession.findUnique({ where: { sessionId: action.sessionId } })
        if (!session) continue // une commande sans session connue (journal tronqué) : on l'ignore plutôt que de deviner
        await prisma.honeypotCommand.create({
          data: { sessionId: action.sessionId, index: action.index, kind: action.kind, command: action.command, response: action.response, at: action.at },
        })
        await prisma.honeypotSession.update({
          where: { sessionId: action.sessionId },
          data: { user: action.user || session.user, commandCount: { increment: 1 } },
        })
      } else if (action.type === 'end') {
        await prisma.honeypotSession.updateMany({ where: { sessionId: action.sessionId, status: 'active' }, data: { status: 'ended', endedAt: action.at } })
      }
    }
  }
}

/** Instantané du bilan de durcissement (posture.json de la sentinelle), pour tracer son évolution */
export async function ingestPosture() {
  let posture: { at: string, checks: Array<{ id: string, status: string }> } | null = null
  try {
    const { readFileSync } = await import('node:fs')
    posture = JSON.parse(readFileSync(`${SENTINEL_DIR}/posture.json`, 'utf8'))
  } catch { return }
  if (!posture) return
  const last = await prisma.postureSnapshot.findFirst({ orderBy: { at: 'desc' } })
  const checks = posture.checks ?? []
  const ok = checks.filter((c) => c.status === 'ok').length
  const warn = checks.filter((c) => c.status === 'warn').length
  const fail = checks.filter((c) => c.status === 'fail').length
  // Pas de doublon si le bilan n'a pas changé depuis le dernier instantané gardé
  if (last && last.ok === ok && last.warn === warn && last.fail === fail) return
  await prisma.postureSnapshot.create({
    data: { at: new Date(posture.at), ok, warn, fail, failing: JSON.stringify(checks.filter((c) => c.status === 'fail').map((c) => c.id)) },
  })
}

export async function ingestAll() {
  await ingestSentinelEvents()
  await ingestHoneypot()
  await ingestPosture()
}
