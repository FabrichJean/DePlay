// Révoque tous les jetons CLI d'un compte
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const user = await getUserSummary(event, id).catch(() => null)
  const result = await prisma.apiToken.deleteMany({ where: { userId: id } })
  await audit(event, { action: 'user.revoke-tokens', targetType: 'user', targetId: id, targetName: user?.email || id, details: { count: result.count } })
  return { ok: true, count: result.count }
})
