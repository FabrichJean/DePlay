// Annonces en fenêtre, avec ce qu'en ont fait les utilisateurs
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const rows = await prisma.announcement.findMany({ orderBy: [{ createdAt: 'desc' }] })
  const [media, stats] = await Promise.all([
    prisma.announcementMedia.findMany({ where: { announcementId: { in: rows.map((row) => row.id) } } }),
    announcementStats(rows.map((row) => row.id)),
  ])
  return {
    items: rows.map((row) => ({
      ...adminAnnouncement(row, media.filter((item) => item.announcementId === row.id)),
      stats: stats.get(row.id),
    })),
  }
})
