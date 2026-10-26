// Crée une annonce (brouillon : personne ne la voit tant qu'elle n'est pas publiée)
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const input = parseAnnouncementInput(await adminBody(event), false)
  const row = await prisma.announcement.create({ data: { ...input, title: input.title as string, createdBy: admin.userId } })
  await audit(event, { action: 'announcement.create', targetType: 'announcement', targetId: row.id, targetName: row.title })
  return adminAnnouncement(row, [])
})
