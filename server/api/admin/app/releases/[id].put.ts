// Publie une version (celle que le site public propose) ou la retire. Une seule version est publiée à la fois.
// Les liens déjà émis pour une autre version cessent de fonctionner : le visiteur en redemande un.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const body = await adminBody(event)
  const published = optionalBool(body.published, 'published')
  const notes = body.notes === undefined ? undefined : text(body.notes, 'Notes', { max: 600 })
  if (published === undefined && notes === undefined) throw createError({ statusCode: 400, statusMessage: 'Nothing to change.' })

  const release = await prisma.appRelease.findUnique({ where: { id } })
  if (!release) throw createError({ statusCode: 404, statusMessage: 'This version does not exist.' })

  if (published === true) {
    await prisma.$transaction([
      prisma.appRelease.updateMany({ where: { platform: release.platform, published: true, NOT: { id } }, data: { published: false } }),
      prisma.appRelease.update({ where: { id }, data: { published: true, publishedAt: new Date(), ...(notes !== undefined ? { notes } : {}) } }),
    ])
  } else {
    await prisma.appRelease.update({ where: { id }, data: { ...(published === false ? { published: false } : {}), ...(notes !== undefined ? { notes } : {}) } })
  }
  const action = published === true ? 'app.release.publish' : published === false ? 'app.release.unpublish' : 'app.release.notes'
  await audit(event, { action, targetType: 'app-release', targetId: id, targetName: release.versionName })
  return { ok: true }
})
