// Analyse pure des lignes de deploy/honeypot/honeypot.mjs (sessions.jsonl) en actions de base de données, sans accès
// au système : testé seul (tests/honeypot.test.mjs). La boucle d'ingestion (server/plugins/ingest.ts) applique ces
// actions avec Prisma.
const clip = (value, length) => String(value ?? '').slice(0, length)

/**
 * Une ligne JSON du honeypot → une action à appliquer, ou null si la ligne est illisible ou sans intérêt.
 * Actions possibles :
 *   { type: 'start', sessionId, ip, at, clientBanner }
 *   { type: 'auth', sessionId, user, password, tries }
 *   { type: 'command', sessionId, user, index, kind, command, response, at }
 *   { type: 'end', sessionId, at }
 */
export function parseHoneypotLine(line) {
  let event
  try { event = JSON.parse(line) } catch { return null }
  if (!event || typeof event !== 'object') return null
  const sessionId = clip(event.sessionId, 80)
  if (!sessionId) return null
  const at = event.at && !Number.isNaN(Date.parse(event.at)) ? new Date(event.at) : new Date()

  if (event.event === 'connect') {
    const ip = clip(event.ip, 60)
    if (!ip) return null
    return { type: 'start', sessionId, ip, at, clientBanner: clip(event.client, 200) }
  }
  if (event.event === 'auth') {
    return { type: 'auth', sessionId, user: clip(event.user, 80), password: clip(event.password, 80), tries: Math.max(0, Math.min(1000, Math.floor(Number(event.tries) || 0))), at }
  }
  if (event.event === 'command' || event.event === 'exec') {
    const index = event.event === 'exec' ? 1 : Math.max(1, Math.floor(Number(event.index) || 1))
    return { type: 'command', sessionId, user: clip(event.user, 80), index, kind: event.event, command: clip(event.command, 500), response: clip(event.response, 500), at }
  }
  if (event.event === 'disconnect') {
    return { type: 'end', sessionId, at }
  }
  return null
}

/** Parse plusieurs lignes d'un coup, en ignorant celles qui ne se lisent pas */
export function parseHoneypotLines(lines) {
  return lines.map(parseHoneypotLine).filter(Boolean)
}
