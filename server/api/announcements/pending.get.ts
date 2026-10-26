// L'annonce à montrer à l'utilisateur connecté, ou rien. Une annonce en cours qu'il n'a ni fermée ni suivie ; si elle a seulement été vue,
// elle revient après une heure. La plus récente passe en premier.
export default defineEventHandler(async (event) => {
  const { userId } = requireSessionUser(event)
  setResponseHeader(event, 'cache-control', 'no-store')
  const now = new Date()

  const live = await prisma.announcement.findMany({
    where: { status: 'published', OR: [{ startsAt: null }, { startsAt: { lte: now } }], AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
    orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
    take: 10,
  })
  if (!live.length) return { announcement: null }

  const views = await prisma.announcementView.findMany({ where: { userId, announcementId: { in: live.map((item) => item.id) } } })
  const seen = new Map(views.map((view) => [view.announcementId, view]))
  const next = live.find((item) => {
    const view = seen.get(item.id)
    if (!view) return true
    if (view.closedAt || view.clickedAt) return false
    return now.getTime() - view.lastViewedAt.getTime() >= RESHOW_AFTER_MS
  })
  if (!next) return { announcement: null }

  const media = await prisma.announcementMedia.findMany({ where: { announcementId: next.id } })
  return { announcement: publicAnnouncement(next, media) }
})
