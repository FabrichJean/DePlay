// L'utilisateur a vu l'annonce, l'a fermée, ou a cliqué sur son lien. Seul son propre compte est concerné.
export default defineEventHandler(async (event) => {
  const { userId } = requireSessionUser(event)
  const id = getRouterParam(event, 'id') ?? ''
  if (!/^[A-Za-z0-9]+$/.test(id)) throw createError({ statusCode: 400, statusMessage: 'Invalid identifier.' })

  const body = (await readBody(event).catch(() => null)) as Record<string, unknown> | null
  const kind = oneOf(body?.event, 'event', ['viewed', 'closed', 'clicked'] as const)
  const via = kind === 'closed' ? oneOf(body?.via, 'via', ['button', 'escape', 'backdrop'] as const, 'button') : ''
  const ms = optionalInt(body?.ms, 'ms', 0, 24 * 60 * 60_000) ?? null
  const slides = optionalInt(body?.slides, 'slides', 0, 50) ?? 0

  const announcement = await prisma.announcement.findUnique({ where: { id }, select: { id: true, status: true } })
  // Une annonce qui n'a jamais été publiée n'a pas d'historique (l'aperçu de l'administration ne passe pas par ici)
  if (!announcement || announcement.status === 'draft') throw createError({ statusCode: 404, statusMessage: 'Announcement not found.' })

  const now = new Date()
  const existing = await prisma.announcementView.findUnique({ where: { announcementId_userId: { announcementId: id, userId } } })

  // Garde-fou : un compte ne peut pas remplir le journal
  const count = await prisma.announcementEvent.count({ where: { announcementId: id, userId } })
  if (count >= MAX_EVENTS_PER_USER) return { ok: true, recorded: false }

  if (kind === 'viewed') {
    if (!existing) {
      await prisma.announcementView.create({ data: { announcementId: id, userId, firstViewedAt: now, lastViewedAt: now, views: 1, slidesSeen: Math.max(1, slides) } }).catch(() => {})
    } else if (now.getTime() - existing.lastViewedAt.getTime() >= VIEW_DEDUPE_MS) {
      await prisma.announcementView.update({ where: { id: existing.id }, data: { lastViewedAt: now, views: { increment: 1 } } })
    } else {
      return { ok: true, recorded: false }
    }
    await prisma.announcementEvent.create({ data: { announcementId: id, userId, event: 'viewed', at: now } })
    return { ok: true, recorded: true }
  }

  // Une action sans affichage préalable (appel direct) est ignorée : seul un compte qui a vu l'annonce peut la fermer ou cliquer
  if (!existing) return { ok: true, recorded: false }

  const firstAction = !existing.closedAt && !existing.clickedAt
  await prisma.announcementView.update({
    where: { id: existing.id },
    data: {
      ...(kind === 'closed' && !existing.closedAt ? { closedAt: now, closeVia: via } : {}),
      ...(kind === 'clicked' && !existing.clickedAt ? { clickedAt: now } : {}),
      ...(firstAction && ms !== null ? { actionMs: ms } : {}),
      slidesSeen: Math.max(existing.slidesSeen, slides),
    },
  })
  await prisma.announcementEvent.create({ data: { announcementId: id, userId, event: kind, detail: via, ms, at: now } })
  return { ok: true, recorded: true }
})
