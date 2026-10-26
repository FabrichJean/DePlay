// Supprime une annonce qui n'a jamais été vue (brouillon). Une annonce vue se retire (« ended ») : son historique reste.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const row = await prisma.announcement.findUnique({ where: { id } })
  if (!row) throw createError({ statusCode: 404, statusMessage: 'This announcement does not exist.' })
  const views = await prisma.announcementView.count({ where: { announcementId: id } })
  if (views || row.status !== 'draft') throw createError({ statusCode: 409, statusMessage: 'This announcement was published: end it instead, so its history is kept.' })
  await prisma.announcementMedia.deleteMany({ where: { announcementId: id } })
  await prisma.announcement.delete({ where: { id } })
  await removeAnnouncementFiles(id)
  await audit(event, { action: 'announcement.delete', targetType: 'announcement', targetId: id, targetName: row.title })
  return { ok: true }
})
