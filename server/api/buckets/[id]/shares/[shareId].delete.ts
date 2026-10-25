// Révoque un lien public
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const project = await loadBucket(event, userId, getRouterParam(event, 'id'))
  const shareId = getRouterParam(event, 'shareId')
  const deleted = await prisma.bucketShare.deleteMany({ where: { id: shareId, projectId: project.id } })
  if (deleted.count === 0) throw createError({ statusCode: 404, statusMessage: 'This link does not exist.' })
  setResponseStatus(event, 204)
  return null
})
