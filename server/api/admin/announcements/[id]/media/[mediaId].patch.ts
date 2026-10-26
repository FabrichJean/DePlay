// Description d'un fichier (lue par les lecteurs d'écran). L'ordre se change avec media/order.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const mediaId = idParam(event, 'mediaId')
  const body = await adminBody(event)
  const media = await prisma.announcementMedia.findFirst({ where: { id: mediaId, announcementId: id }, select: { id: true } })
  if (!media) throw createError({ statusCode: 404, statusMessage: 'This file does not exist.' })
  if (body.alt === undefined) throw createError({ statusCode: 400, statusMessage: 'Nothing to change.' })
  await prisma.announcementMedia.update({ where: { id: mediaId }, data: { alt: text(body.alt, 'alt', { max: 200 }) } })
  return { ok: true }
})
