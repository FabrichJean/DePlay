import type { H3Event } from 'h3'

// Renvoie l'utilisateur de la requête (session Clerk ou jeton CLI), ou une 401 si personne n'est connecté
export function requireUser(event: H3Event) {
  const token = event.context.apiToken
  if (token) {
    assertNotSuspended(token.userId)
    return { userId: token.userId }
  }

  return requireSessionUser(event)
}

// Ouverture d'un shell : session Clerk, ou jeton CLI créé avec l'accès au shell (viaToken : son nom, pour le journal)
export function requireShellUser(event: H3Event): { userId: string, viaToken: string | null } {
  const token = event.context.apiToken
  if (token) {
    assertNotSuspended(token.userId)
    if (!token.allowShell) {
      throw createError({ statusCode: 403, statusMessage: 'This token cannot open shells. Create a token with shell access in Settings → CLI tokens.' })
    }
    return { userId: token.userId, viaToken: token.name }
  }

  return { userId: requireSessionUser(event).userId, viaToken: null }
}

// Session Clerk uniquement : un jeton CLI ne peut pas gérer les jetons
export function requireSessionUser(event: H3Event) {
  const auth = event.context.auth?.()

  if (!auth?.userId) {
    throw createError({ statusCode: 401, statusMessage: 'Sign in required' })
  }
  // Un compte suspendu par l'administration n'a plus accès à l'API (sauf /api/platform, qui lui explique pourquoi)
  assertNotSuspended(auth.userId)
  // Historique des connexions de l'administration : une trace par session, sans ralentir la requête
  touchSession(event, auth)

  return auth
}
