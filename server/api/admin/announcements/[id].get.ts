export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const row = await prisma.announcement.findUnique({ where: { id } })
  if (!row) throw createError({ statusCode: 404, statusMessage: 'This announcement does not exist.' })
  const [media, stats] = await Promise.all([prisma.announcementMedia.findMany({ where: { announcementId: id } }), announcementStats([id])])
  return { ...adminAnnouncement(row, media), stats: stats.get(id), limits: { maxMedia: MAX_MEDIA, imageMb: MAX_BYTES.image / 1048576, gifMb: MAX_BYTES.gif / 1048576, videoMb: MAX_BYTES.video / 1048576 } }
})
