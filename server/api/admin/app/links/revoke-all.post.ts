// Retire tous les liens encore utilisables (par exemple après avoir retiré une version, ou en cas d'abus)
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const result = await prisma.appLink.updateMany({
    where: { revokedAt: null, completedAt: null, expiresAt: { gt: new Date() } },
    data: { revokedAt: new Date(), revokedBy: admin.name },
  })
  await audit(event, { action: 'app.links.revoke-all', targetType: 'app', targetName: 'download links', details: { revoked: result.count } })
  return { ok: true, revoked: result.count }
})
