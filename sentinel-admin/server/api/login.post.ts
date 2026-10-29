// Connexion : un seul mot de passe partagé. Un essai qui échoue compte contre l'adresse IP (pas contre le mot de
// passe lui-même, qu'on ne connaît qu'au moment de vérifier) : 8 essais par 10 minutes, au-delà on refuse sans même
// regarder le mot de passe, pour ralentir un robot sans se verrouiller soi-même en cas de faute de frappe répétée.
const attempts = new Map<string, { count: number, windowStart: number }>()
const WINDOW_MS = 10 * 60_000
const MAX_ATTEMPTS = 8

setInterval(() => { const now = Date.now(); for (const [ip, e] of attempts) if (now - e.windowStart > WINDOW_MS) attempts.delete(ip) }, 60_000).unref()

export default defineEventHandler(async (event) => {
  const ip = getRequestIP(event, { xForwardedFor: true }) || 'unknown'
  const now = Date.now()
  const entry = attempts.get(ip)
  if (entry && now - entry.windowStart < WINDOW_MS) {
    if (entry.count >= MAX_ATTEMPTS) throw createError({ statusCode: 429, statusMessage: 'Too many attempts. Wait a few minutes.' })
    entry.count++
  } else {
    attempts.set(ip, { count: 1, windowStart: now })
  }

  const body = await readBody<{ password?: string, name?: string }>(event)
  const password = String(body?.password || '')
  const hash = process.env.SENTINEL_ADMIN_PASSWORD_HASH || ''
  if (!hash) throw createError({ statusCode: 500, statusMessage: 'SENTINEL_ADMIN_PASSWORD_HASH is not set on the server' })
  if (!password || !verifyPassword(password, hash)) throw createError({ statusCode: 401, statusMessage: 'Wrong password' })

  attempts.delete(ip)
  const name = String(body?.name || '').trim().slice(0, 60) || 'admin'
  setSessionCookie(event, name)
  return { ok: true, name }
})
