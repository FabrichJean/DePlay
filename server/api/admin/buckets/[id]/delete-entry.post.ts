import { rm } from 'node:fs/promises'

// Supprime un fichier ou un dossier d'un bucket (contenu illicite, abus). Confirmation : le chemin exact. Ses liens de partage disparaissent avec lui.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const body = await adminBody(event)
  const project = await prisma.project.findUnique({ where: { id } })
  if (!project || project.type !== 'bucket') throw createError({ statusCode: 404, statusMessage: 'Bucket not found' })

  const segments = parsePath(body.path, { allowEmpty: false })
  const path = joinPath(segments)
  requireConfirmation(body, path)

  const result = await withBucketLock(id, async () => {
    if (!(await entryStat(id, segments))) throw createError({ statusCode: 404, statusMessage: 'This item does not exist.' })
    const size = await treeSize(absolutePath(id, segments))
    await rm(absolutePath(id, segments), { recursive: true, force: true })
    await adjustUsage(id, -size.bytes, -size.files)
    const shares = await prisma.bucketShare.deleteMany({ where: { projectId: id, OR: [{ path }, { path: { startsWith: `${path}/` } }] } })
    return { ...size, shares: shares.count }
  })
  await audit(event, { action: 'bucket.delete-entry', targetType: 'bucket', targetId: id, targetName: project.name, details: { path, bytes: result.bytes, files: result.files, sharesRemoved: result.shares } })
  return { ok: true, ...result }
})
