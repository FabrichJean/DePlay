// Révoque un lien public de fichier
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const share = await prisma.bucketShare.findUnique({ where: { id } })
  if (!share) throw createError({ statusCode: 404, statusMessage: 'This link does not exist.' })
  await prisma.bucketShare.delete({ where: { id } })
  const project = await prisma.project.findUnique({ where: { id: share.projectId }, select: { name: true } })
  await audit(event, { action: 'share.revoke', targetType: 'bucket', targetId: share.projectId, targetName: project?.name ?? share.projectId, details: { path: share.path, downloads: share.downloads } })
  return { ok: true }
})
