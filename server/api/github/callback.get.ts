// Retour de GitHub : vérifie l'état, échange le code contre un jeton, le chiffre et le rattache au compte connecté
export default defineEventHandler(async (event) => {
  const { userId } = requireSessionUser(event)
  const config = githubOAuth()
  if (!config) throw createError({ statusCode: 503, statusMessage: 'GitHub connection is not set up on this server.' })

  const query = getQuery(event)
  const [state, back = 'import', owner] = (getCookie(event, GITHUB_STATE_COOKIE) ?? '').split('.')
  deleteCookie(event, GITHUB_STATE_COOKIE, GITHUB_STATE_COOKIE_OPTIONS)
  setResponseHeader(event, 'cache-control', 'no-store')

  const fail = (reason: string) => {
    activity(event, { action: 'github.connect.failed', targetType: 'github', details: { code: reason } })
    return sendRedirect(event, githubReturnPath(back, reason === 'access_denied' ? 'denied' : 'failed'), 302)
  }

  if (!state || query.state !== state || owner !== userId) return fail('state_mismatch')
  if (typeof query.error === 'string') return fail(query.error.slice(0, 60))
  const code = typeof query.code === 'string' ? query.code : ''
  if (!code) return fail('no_code')

  try {
    const grant = await (await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret, code, redirect_uri: config.redirectUri }),
      signal: AbortSignal.timeout(15_000),
    })).json() as { access_token?: string, scope?: string, error?: string }
    if (!grant.access_token) return fail(grant.error ?? 'no_token')

    const response = await fetch('https://api.github.com/user', {
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${grant.access_token}` },
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) return fail(`github_${response.status}`)
    const profile = await response.json() as { id: number, login: string }

    const previous = await prisma.githubConnection.findUnique({ where: { userId } })
    const data = { githubId: String(profile.id), login: profile.login, token: sealSecret(grant.access_token), scopes: grant.scope ?? '' }
    await prisma.githubConnection.upsert({ where: { userId }, create: { userId, ...data }, update: data })
    // L'ancien jeton ne sert plus
    if (previous) await revokeGithubToken(previous.token)

    activity(event, { action: 'github.connect.completed', targetType: 'github', targetId: data.githubId, targetName: data.login, details: { scopes: data.scopes } })
    return sendRedirect(event, githubReturnPath(back, 'connected'), 302)
  } catch (error) {
    console.error(`GitHub connection failed: ${(error as Error).message}`)
    return fail('exception')
  }
})
