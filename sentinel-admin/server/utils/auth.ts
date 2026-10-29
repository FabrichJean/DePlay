// Authentification : un seul mot de passe partagé (pas de compte par personne, cette app n'a qu'un seul rôle :
// administrateur). Haché avec scrypt (node:crypto, aucune dépendance ajoutée), session signée par HMAC dans un
// cookie httpOnly. Le nom tapé à la connexion n'est là que pour l'audit (AdminAction.by), ce n'est pas un compte.
import { scryptSync, randomBytes, timingSafeEqual, createHmac } from 'node:crypto'
import type { H3Event } from 'h3'

const SESSION_MAX_AGE = 12 * 3600 // 12 h
const COOKIE = 'sentinel_session'

export function hashPassword(password: string): string {
  const salt = randomBytes(16)
  const hash = scryptSync(password, salt, 64)
  return `scrypt:${salt.toString('hex')}:${hash.toString('hex')}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = String(stored || '').split(':')
  // Buffer.from(x, 'hex') est permissif (un texte invalide donne un tampon tronqué, parfois vide) : on vérifie d'abord
  // que les deux parties sont bien de l'hexadécimal de la bonne longueur, sinon deux tampons vides se compareraient égaux.
  if (parts.length !== 3 || parts[0] !== 'scrypt' || !/^[0-9a-f]{32}$/.test(parts[1]) || !/^[0-9a-f]{128}$/.test(parts[2])) return false
  try {
    const salt = Buffer.from(parts[1], 'hex')
    const expected = Buffer.from(parts[2], 'hex')
    const actual = scryptSync(password, salt, expected.length)
    return actual.length === expected.length && timingSafeEqual(actual, expected)
  } catch { return false }
}

function secret(): string {
  const value = process.env.SENTINEL_ADMIN_SESSION_SECRET
  if (!value || value.length < 32) throw new Error('SENTINEL_ADMIN_SESSION_SECRET must be set (openssl rand -hex 32)')
  return value
}

function sign(payload: string): string {
  return createHmac('sha256', secret()).update(payload).digest('hex')
}

export function createSessionToken(name: string): string {
  const payload = JSON.stringify({ name: String(name || 'admin').slice(0, 60), iat: Date.now() })
  const encoded = Buffer.from(payload).toString('base64url')
  return `${encoded}.${sign(encoded)}`
}

export function verifySessionToken(token: string | undefined): { name: string, iat: number } | null {
  if (!token) return null
  const [encoded, sig] = token.split('.')
  if (!encoded || !sig) return null
  let expected: string
  try { expected = sign(encoded) } catch { return null }
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
    if (Date.now() - payload.iat > SESSION_MAX_AGE * 1000) return null
    return payload
  } catch { return null }
}

export function setSessionCookie(event: H3Event, name: string) {
  setCookie(event, COOKIE, createSessionToken(name), {
    httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: SESSION_MAX_AGE,
  })
}

export function clearSessionCookie(event: H3Event) {
  deleteCookie(event, COOKIE, { path: '/' })
}

export function currentSession(event: H3Event) {
  return verifySessionToken(getCookie(event, COOKIE))
}

/** À appeler en tête de chaque route protégée : lève 401 si la session est absente ou expirée */
export function requireSession(event: H3Event) {
  const session = currentSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Not signed in' })
  return session
}
