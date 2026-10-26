// L'annonce à montrer à l'utilisateur connecté, ou rien. Une annonce en cours qu'il n'a ni fermée ni suivie ; si elle a seulement été vue,
// elle revient après une heure. La plus récente passe en premier ; une annonce de bienvenue (comptes récents) passe avant les autres.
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

  // Annonces réservées aux nouveaux comptes : la date d'inscription vient de Clerk, lue seulement s'il y en a une en cours
  let signedUpAt = 0
  if (live.some((item) => item.audience === 'new')) {
    try {
      const user = await getUserSummary(event, userId)
      signedUpAt = user ? new Date(user.createdAt).getTime() : 0
    } catch {
      // Clerk injoignable : on ne montre pas l'annonce de bienvenue cette fois-ci
    }
  }
  const eligible = live
    .filter((item) => item.audience !== 'new' || (signedUpAt > 0 && now.getTime() - signedUpAt < item.newUserDays * 86_400_000))
    .sort((a, b) => Number(b.audience === 'new') - Number(a.audience === 'new'))
  if (!eligible.length) return { announcement: null }

  const views = await prisma.announcementView.findMany({ where: { userId, announcementId: { in: eligible.map((item) => item.id) } } })
  const seen = new Map(views.map((view) => [view.announcementId, view]))
  const next = eligible.find((item) => {
    const view = seen.get(item.id)
    if (!view) return true
    if (view.closedAt || view.clickedAt) return false
    return now.getTime() - view.lastViewedAt.getTime() >= RESHOW_AFTER_MS
  })
  if (!next) return { announcement: null }

  const media = await prisma.announcementMedia.findMany({ where: { announcementId: next.id } })
  return { announcement: publicAnnouncement(next, media) }
})
