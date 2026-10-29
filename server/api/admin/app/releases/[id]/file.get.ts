import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'

// Téléchargement direct d'une version par l'administration (par exemple pour la tester avant de la publier)
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const release = await prisma.appRelease.findUnique({ where: { id } })
  if (!release) throw createError({ statusCode: 404, statusMessage: 'This version does not exist.' })
  const info = await stat(releasePath(release.file)).catch(() => null)
  if (!info?.isFile()) throw createError({ statusCode: 404, statusMessage: 'The file is missing on the server.' })

  await audit(event, { action: 'app.release.download', targetType: 'app-release', targetId: id, targetName: release.versionName })
  setResponseHeaders(event, {
    'content-type': 'application/vnd.android.package-archive',
    'content-disposition': `attachment; filename="${release.fileName}"`,
    'content-length': String(info.size),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  return sendStream(event, createReadStream(releasePath(release.file)))
})
