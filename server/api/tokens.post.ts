const MAX_TOKENS = 10
const MAX_ADMIN_TOKENS = 3
const ADMIN_TOKEN_DAYS = 30

// Crée un jeton CLI. Le jeton en clair est renvoyé une seule fois.
export default defineEventHandler(async (event) => {
  const { userId } = requireSessionUser(event)

  const body = await readBody<{ name?: string, allowShell?: boolean, allowAdmin?: boolean }>(event)
  const name = body?.name?.trim() ?? ''
  if (!name || name.length > 40) {
    throw createError({ statusCode: 400, statusMessage: 'Name the token (1–40 characters).' })
  }

  const count = await prisma.apiToken.count({ where: { userId } })
  if (count >= MAX_TOKENS) {
    throw createError({ statusCode: 409, statusMessage: `Limit of ${MAX_TOKENS} tokens reached. Revoke one first.` })
  }

  // Un jeton d'administration (application Android) : réservé aux administrateurs, créé depuis le navigateur seulement
  // (requireSessionUser plus haut), limité à 30 jours et à trois par compte. Le droit est revérifié à chaque requête (requireAdmin).
  const allowAdmin = body?.allowAdmin === true
  let expiresAt: Date | null = null
  if (allowAdmin) {
    if (!(await isAdmin(event, userId))) throw createError({ statusCode: 403, statusMessage: 'Only administrators can create an administration token.' })
    if (await prisma.apiToken.count({ where: { userId, allowAdmin: true } }) >= MAX_ADMIN_TOKENS) {
      throw createError({ statusCode: 409, statusMessage: `Limit of ${MAX_ADMIN_TOKENS} administration tokens reached. Revoke one first.` })
    }
    expiresAt = new Date(Date.now() + ADMIN_TOKEN_DAYS * 24 * 60 * 60_000)
  }

  const { token, hash, prefix } = generateToken()
  const row = await prisma.apiToken.create({ data: { userId, name, tokenHash: hash, prefix, allowShell: body?.allowShell === true, allowAdmin, expiresAt } })

  activity(event, { action: 'token.create', targetType: 'token', targetId: row.id, targetName: row.name, details: { allowShell: row.allowShell, allowAdmin: row.allowAdmin, expires: expiresAt?.toISOString() ?? null } })
  setResponseStatus(event, 201)
  return { id: row.id, name: row.name, prefix: row.prefix, createdAt: row.createdAt.toISOString(), lastUsedAt: null, allowShell: row.allowShell, allowAdmin: row.allowAdmin, expiresAt: row.expiresAt?.toISOString() ?? null, token }
})
