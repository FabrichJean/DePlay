// Description d'un fichier (lecteurs d'écran) ou déplacement d'un cran dans l'ordre d'affichage
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const mediaId = idParam(event, 'mediaId')
  const body = await adminBody(event)
  const items = await prisma.announcementMedia.findMany({ where: { announcementId: id }, orderBy: { position: 'asc' } })
  const index = items.findIndex((item) => item.id === mediaId)
  if (index < 0) throw createError({ statusCode: 404, statusMessage: 'This file does not exist.' })

  if (body.alt !== undefined) await prisma.announcementMedia.update({ where: { id: mediaId }, data: { alt: text(body.alt, 'alt', { max: 200 }) } })
  if (body.move !== undefined) {
    const move = oneOf(body.move, 'move', ['up', 'down'] as const)
    const other = items[move === 'up' ? index - 1 : index + 1]
    if (other) {
      // Les positions sont échangées dans une seule transaction
      await prisma.$transaction([
        prisma.announcementMedia.update({ where: { id: items[index].id }, data: { position: other.position } }),
        prisma.announcementMedia.update({ where: { id: other.id }, data: { position: items[index].position } }),
      ])
    }
  }
  return { ok: true }
})
