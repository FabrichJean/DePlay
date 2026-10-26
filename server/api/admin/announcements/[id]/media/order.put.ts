// Réordonne les fichiers d'une annonce (glisser-déposer) : le corps contient tous les identifiants, dans le nouvel ordre
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const body = await adminBody(event)
  const announcement = await prisma.announcement.findUnique({ where: { id }, select: { title: true } })
  if (!announcement) throw createError({ statusCode: 404, statusMessage: 'This announcement does not exist.' })
  const items = await prisma.announcementMedia.findMany({ where: { announcementId: id }, select: { id: true } })
  const ordered = applyOrder(items, body.ids)
  await prisma.$transaction(ordered.map((item, position) => prisma.announcementMedia.update({ where: { id: item.id }, data: { position } })))
  await audit(event, { action: 'announcement.media.reorder', targetType: 'announcement', targetId: id, targetName: announcement.title, details: { ids: ordered.map((item) => item.id) } })
  return { ok: true }
})
