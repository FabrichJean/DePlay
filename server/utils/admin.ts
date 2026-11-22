import type { H3Event } from 'h3'

// Administrateurs de la plateforme. Ils sont désignés dans .env, jamais dans la base : personne ne peut se donner ce droit depuis l'application.
//   DEPLAY_ADMIN_IDS     identifiants Clerk (user_…), séparés par des virgules
//   DEPLAY_ADMIN_EMAILS  adresses e-mail principales ET vérifiées chez Clerk (utile quand on ne connaît pas l'identifiant)
// Sans aucune des deux variables, il n'y a pas d'administrateur et /api/admin n'existe pour personne (404).
function list(name: string): string[] {
  return (process.env[name] ?? '').split(',').map((value) => value.trim()).filter(Boolean)
}

const adminIds = () => new Set(list('DEPLAY_ADMIN_IDS'))
const adminEmails = () => new Set(list('DEPLAY_ADMIN_EMAILS').map((email) => email.toLowerCase()))

export function adminConfigured(): boolean {
  return adminIds().size > 0 || adminEmails().size > 0
}

// Vrai seulement si l'identifiant figure dans DEPLAY_ADMIN_IDS (jamais par e-mail) : contrôle synchrone, sans appel
// à Clerk, utilisable partout où les limites de ressources d'un compte sont calculées (y compris par le worker,
// qui lit la même variable dans son .env mais ne peut pas interroger Clerk). Un administrateur désigné seulement
// par e-mail dans .env n'a pas de ressources illimitées tant que son identifiant n'est pas aussi dans DEPLAY_ADMIN_IDS.
export function isAdminId(userId: string): boolean {
  return adminIds().has(userId)
}

// Résultat gardé 5 minutes : retirer un administrateur de .env prend effet au redémarrage de l'application, une adresse retirée de Clerk en 5 minutes au plus
const emailCache = new Map<string, { at: number, admin: boolean }>()
const EMAIL_TTL_MS = 5 * 60_000

export async function isAdmin(event: H3Event, userId: string): Promise<boolean> {
  if (adminIds().has(userId)) return true
  const emails = adminEmails()
  if (!emails.size) return false

  const hit = emailCache.get(userId)
  if (hit && Date.now() - hit.at < EMAIL_TTL_MS) return hit.admin
  const user = await getUserSummary(event, userId).catch(() => null)
  const admin = Boolean(user && user.emailVerified && emails.has(user.email.toLowerCase()))
  emailCache.set(userId, { at: Date.now(), admin })
  return admin
}

export interface AdminContext {
  userId: string
  name: string
}

// L'administration s'ouvre avec une session de navigateur, ou avec un jeton créé exprès pour l'application Android (allowAdmin :
// émis par un administrateur depuis le navigateur, valable 30 jours). Un jeton CLI ordinaire n'ouvre jamais l'administration :
// un jeton volé ne doit pas donner la plateforme. Dans les deux cas le compte doit être administrateur À CET INSTANT.
// Toute autre personne reçoit un 404, comme si ces routes n'existaient pas.
export async function requireAdmin(event: H3Event): Promise<AdminContext> {
  const notFound = () => createError({ statusCode: 404, statusMessage: 'Not found' })
  const token = event.context.apiToken
  if (token && !token.allowAdmin) throw notFound()
  const auth = token ? { userId: token.userId } : event.context.auth?.()
  if (!auth?.userId) throw notFound()
  if (!(await isAdmin(event, auth.userId))) {
    // Un compte connecté qui insiste sur l'administration la cherche : trois essais en dix minutes suffisent à le signaler
    securitySignal('app.admin-probe', auth.userId, { threshold: 3, windowMs: 10 * 60_000, severity: 'medium', title: 'A signed-in user is probing the administration', detail: `Account ${auth.userId} requested administration routes it has no access to (${event.path}).`, data: { userId: auth.userId, path: event.path, ip: clientIp(event) } })
    throw notFound()
  }

  const user = await getUserSummary(event, auth.userId).catch(() => null)
  const who = user ? `${user.name} <${user.email}>` : auth.userId
  const context: AdminContext = { userId: auth.userId, name: token ? `${who} (app token “${token.name}”)` : who }
  event.context.admin = context
  return context
}

// Un administrateur ne peut être ni suspendu, ni supprimé, ni voir ses droits touchés depuis l'administration
export async function assertNotAdminTarget(event: H3Event, targetUserId: string, action: string): Promise<void> {
  if (await isAdmin(event, targetUserId)) {
    throw createError({ statusCode: 409, statusMessage: `${action} is refused: this account is an administrator.` })
  }
}

declare module 'h3' {
  interface H3EventContext {
    admin?: AdminContext
  }
}
