// Retire un lien : il cesse de fonctionner tout de suite (un téléchargement déjà en cours se termine)
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = idParam(event)
  const link = await prisma.appLink.findUnique({ where: { id } })
  if (!link) throw createError({ statusCode: 404, statusMessage: 'This link does not exist.' })
  if (link.revokedAt) return { ok: true }
  await prisma.appLink.update({ where: { id }, data: { revokedAt: new Date(), revokedBy: admin.name } })
  await audit(event, { action: 'app.link.revoke', targetType: 'app-link', targetId: id, targetName: link.userId || link.ip, details: { ip: link.ip } })
  return { ok: true }
})
