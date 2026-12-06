import { clerkClient } from '@clerk/nuxt/server'
import type { H3Event } from 'h3'

// Jeton OAuth GitHub de l'utilisateur : d'abord la connexion faite avec Deplay (GithubConnection), sinon celle conservée par Clerk
// (comptes reliés avant, ou OAuth App non configurée). Null si le compte n'est pas connecté à GitHub.
export async function githubToken(event: H3Event, userId: string): Promise<string | null> {
  const own = await prisma.githubConnection.findUnique({ where: { userId }, select: { token: true } })
  if (own) return openSecret(own.token)
  const tokens = await clerkClient(event).users.getUserOauthAccessToken(userId, 'github')
  return tokens.data[0]?.token ?? null
}
