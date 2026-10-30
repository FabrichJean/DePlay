// Authentification de la CLI : « Authorization: Bearer dpl_… ». Un jeton inconnu est refusé tout de suite,
// pour ne pas retomber silencieusement sur une requête anonyme.
export default defineEventHandler(async (event) => {
  if (!event.path.startsWith('/api/')) return

  const header = getHeader(event, 'authorization')
  if (!header?.startsWith(`Bearer ${TOKEN_PREFIX}`)) return

  const row = await prisma.apiToken.findUnique({ where: { tokenHash: hashToken(header.slice(7).trim()) } })
  if (!row) {
    // Un jeton inconnu : une faute de frappe, ou quelqu'un qui en devine. Dix essais en dix minutes depuis la même adresse sont signalés.
    securitySignal('app.token-guess', clientIp(event), { threshold: 10, windowMs: 10 * 60_000, severity: 'medium', title: 'Someone is trying invalid API tokens', detail: `Repeated requests with unknown or revoked CLI tokens from ${clientIp(event)}.`, data: { ip: clientIp(event), path: event.path } })
    throw createError({ statusCode: 401, statusMessage: 'Invalid or revoked API token' })
  }

  // Un jeton d'administration expire : l'application demande alors d'en créer un nouveau
  if (row.expiresAt && row.expiresAt.getTime() < Date.now()) {
    throw createError({ statusCode: 401, statusMessage: 'This API token has expired. Create a new one in Settings → CLI tokens.' })
  }

  event.context.apiToken = { id: row.id, userId: row.userId, name: row.name, allowShell: row.allowShell, allowAdmin: row.allowAdmin }
  await prisma.apiToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } })
})
