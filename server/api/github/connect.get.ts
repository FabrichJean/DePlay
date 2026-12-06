import { randomBytes } from 'node:crypto'

// Démarre la connexion GitHub : état aléatoire lié au compte (cookie), puis page d'autorisation de GitHub
export default defineEventHandler((event) => {
  const { userId } = requireSessionUser(event)
  const config = githubOAuth()
  if (!config) throw createError({ statusCode: 503, statusMessage: 'GitHub connection is not set up on this server.' })

  const state = randomBytes(24).toString('hex')
  const back = githubReturnKey(getQuery(event).return)
  setCookie(event, GITHUB_STATE_COOKIE, `${state}.${back}.${userId}`, { ...GITHUB_STATE_COOKIE_OPTIONS, maxAge: 600 })
  activity(event, { action: 'github.connect.started', targetType: 'github' })

  const url = new URL('https://github.com/login/oauth/authorize')
  url.search = new URLSearchParams({ client_id: config.clientId, redirect_uri: config.redirectUri, scope: 'repo', state, prompt: 'select_account' }).toString()
  setResponseHeader(event, 'cache-control', 'no-store')
  return sendRedirect(event, url.toString(), 302)
})
