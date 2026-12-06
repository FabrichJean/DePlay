import { appUrl } from '../../utils/platform-urls.mjs'

// Connexion GitHub propre à Deplay (OAuth App). Active seulement si les trois réglages sont présents :
// sans eux, l'application garde la liaison GitHub de Clerk. Les jetons sont toujours chiffrés au repos.
export function githubOAuth(): { clientId: string, clientSecret: string, redirectUri: string } | null {
  const clientId = process.env.DEPLAY_GITHUB_CLIENT_ID?.trim()
  const clientSecret = process.env.DEPLAY_GITHUB_CLIENT_SECRET?.trim()
  if (!clientId || !clientSecret || !process.env.DEPLAY_SECRETS_KEY) return null
  return { clientId, clientSecret, redirectUri: `${appUrl()}/api/github/callback` }
}

// Préfixe __Host- : un site publié sur un sous-domaine ne peut pas poser ni remplacer ce cookie
export const GITHUB_STATE_COOKIE = '__Host-deplay-github-state'
export const GITHUB_STATE_COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: 'lax' as const, path: '/' }

// Pages où l'on peut revenir après GitHub (liste fermée : pas de redirection libre)
const RETURNS: Record<string, string> = { import: '/new/website', settings: '/settings?tab=connections' }
export const githubReturnKey = (value: unknown): string => (value === 'settings' ? 'settings' : 'import')
export const githubReturnPath = (key: string, result: string): string => {
  const path = RETURNS[githubReturnKey(key)]
  return `${path}${path.includes('?') ? '&' : '?'}github=${result}`
}

// Révoque ce jeton seulement. Surtout pas l'autorisation entière (/grant) : elle couperait les autres comptes Deplay
// reliés au même compte GitHub.
export async function revokeGithubToken(sealed: string): Promise<boolean> {
  const config = githubOAuth()
  if (!config) return false
  try {
    const response = await fetch(`https://api.github.com/applications/${config.clientId}/token`, {
      method: 'DELETE',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64')}`,
      },
      body: JSON.stringify({ access_token: openSecret(sealed) }),
      signal: AbortSignal.timeout(10_000),
    })
    return response.status === 204
  } catch {
    return false
  }
}

// Retire la connexion d'un compte (déconnexion ou suppression du compte)
export async function forgetGithubConnection(userId: string): Promise<boolean> {
  const row = await prisma.githubConnection.findUnique({ where: { userId } })
  if (!row) return false
  await revokeGithubToken(row.token)
  await prisma.githubConnection.deleteMany({ where: { userId } })
  return true
}
