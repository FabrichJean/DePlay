// Publie, retire ou remet en brouillon une annonce. Publier exige un titre et un contenu (texte ou média).
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const body = await adminBody(event)
  const to = oneOf(body.to, 'to', ['published', 'ended', 'draft'] as const)
  const row = await prisma.announcement.findUnique({ where: { id } })
  if (!row) throw createError({ statusCode: 404, statusMessage: 'This announcement does not exist.' })

  if (to === 'published') {
    const media = await prisma.announcementMedia.count({ where: { announcementId: id } })
    if (!row.title.trim() || (!row.body.trim() && !media)) throw createError({ statusCode: 400, statusMessage: 'Add a text or at least one image or video before publishing.' })
    if (row.status === 'published') throw createError({ statusCode: 409, statusMessage: 'This announcement is already published.' })
  }
  if (to === 'ended' && row.status !== 'published') throw createError({ statusCode: 409, statusMessage: 'Only a published announcement can be ended.' })
  if (to === 'draft') {
    // Remettre en brouillon efface l'idée même qu'elle ait été vue : refusé dès qu'un compte l'a vue (la retirer garde l'historique)
    const views = await prisma.announcementView.count({ where: { announcementId: id } })
    if (views) throw createError({ statusCode: 409, statusMessage: 'Users have already seen this announcement. End it instead: its history is kept.' })
  }

  const updated = await prisma.announcement.update({
    where: { id },
    data: { status: to, ...(to === 'published' && row.status !== 'ended' ? { publishedAt: new Date() } : {}), ...(to === 'draft' ? { publishedAt: null } : {}) },
  })
  await audit(event, { action: `announcement.${to === 'published' ? 'publish' : to === 'ended' ? 'end' : 'unpublish'}`, targetType: 'announcement', targetId: id, targetName: row.title, details: { from: row.status } })
  return adminAnnouncement(updated, await prisma.announcementMedia.findMany({ where: { announcementId: id } }))
})
