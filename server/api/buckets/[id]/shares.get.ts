// Liens publics d'un bucket (les liens expirés sont retirés au passage)
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const project = await loadBucket(event, userId, getRouterParam(event, 'id'), { need: 'viewer' })

  await prisma.bucketShare.deleteMany({ where: { projectId: project.id, expiresAt: { lt: new Date() } } })
  const rows = await prisma.bucketShare.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' } })
  const origin = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin
  return {
    shares: rows.map((row) => ({
      id: row.id,
      path: row.path,
      url: `${origin}/s/${row.token}`,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      downloads: row.downloads,
      createdAt: row.createdAt.toISOString(),
    })),
  }
})
