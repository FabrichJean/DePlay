// Modifie le contenu d'une annonce (texte, lien, fenêtre d'affichage). Les médias ont leurs propres routes.
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = idParam(event)
  const input = parseAnnouncementInput(await adminBody(event), true)
  if (!Object.keys(input).length) throw createError({ statusCode: 400, statusMessage: 'Nothing to change.' })
  const current = await prisma.announcement.findUnique({ where: { id } })
  if (!current) throw createError({ statusCode: 404, statusMessage: 'This announcement does not exist.' })
  // Les deux dates sont validées ensemble, avec celle qui n'a pas changé
  const startsAt = input.startsAt !== undefined ? input.startsAt : current.startsAt
  const endsAt = input.endsAt !== undefined ? input.endsAt : current.endsAt
  if (startsAt && endsAt && endsAt <= startsAt) throw createError({ statusCode: 400, statusMessage: 'The end must come after the start.' })
  const row = await prisma.announcement.update({ where: { id }, data: input })
  const media = await prisma.announcementMedia.findMany({ where: { announcementId: id } })
  await audit(event, { action: 'announcement.update', targetType: 'announcement', targetId: id, targetName: row.title, details: { changed: Object.keys(input), by: admin.userId } })
  return adminAnnouncement(row, media)
})
