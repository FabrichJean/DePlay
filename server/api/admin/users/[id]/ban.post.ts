// Bannit un compte chez Clerk (il ne peut plus du tout se connecter) ou rétablit l'accès
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = idParam(event)
  const body = await adminBody(event)
  const banned = optionalBool(body.banned, 'banned')
  if (banned === undefined) throw createError({ statusCode: 400, statusMessage: 'banned is required.' })
  if (banned) {
    if (id === admin.userId) throw createError({ statusCode: 409, statusMessage: 'You cannot ban your own account.' })
    await assertNotAdminTarget(event, id, 'Ban')
  }
  const user = await getUserSummary(event, id).catch(() => null)
  if (!user) throw createError({ statusCode: 404, statusMessage: 'This account does not exist in Clerk.' })
  await setClerkBan(event, id, banned)
  if (banned) await queueCommand('shell', 'kill-owner', { ownerId: id }, admin.userId)
  await audit(event, { action: banned ? 'user.ban' : 'user.unban', targetType: 'user', targetId: id, targetName: user.email || id })
  return { ok: true }
})
