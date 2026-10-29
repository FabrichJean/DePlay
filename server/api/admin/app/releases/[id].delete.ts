import { rm } from 'node:fs/promises'

// Supprime une version et son fichier. Les lignes de suivi des liens restent (historique), mais ces liens ne servent plus rien.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const body = await adminBody(event)
  const release = await prisma.appRelease.findUnique({ where: { id } })
  if (!release) throw createError({ statusCode: 404, statusMessage: 'This version does not exist.' })
  requireConfirmation(body, release.versionName)

  await prisma.appRelease.delete({ where: { id } })
  await rm(releasePath(release.file), { force: true })
  await audit(event, { action: 'app.release.delete', targetType: 'app-release', targetId: id, targetName: release.versionName, details: { wasPublished: release.published, sha256: release.sha256 } })
  return { ok: true }
})
