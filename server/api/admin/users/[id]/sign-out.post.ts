// Déconnecte le compte de tous ses appareils (sessions Clerk) et ferme son shell
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = idParam(event)
  const user = await getUserSummary(event, id).catch(() => null)
  const sessions = await revokeSessions(event, id)
  await queueCommand('shell', 'kill-owner', { ownerId: id }, admin.userId)
  await audit(event, { action: 'user.sign-out', targetType: 'user', targetId: id, targetName: user?.email || id, details: { sessions } })
  return { ok: true, sessions }
})
