// Révoque un jeton CLI
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const token = await prisma.apiToken.findUnique({ where: { id } })
  if (!token) throw createError({ statusCode: 404, statusMessage: 'This token does not exist.' })
  await prisma.apiToken.delete({ where: { id } })
  await audit(event, { action: 'token.revoke', targetType: 'user', targetId: token.userId, targetName: `${token.name} (${token.prefix}…)`, details: { shell: token.allowShell } })
  return { ok: true }
})
