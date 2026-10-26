import type { NewsEntry } from '../../../../types/news'

// Modifie une nouveauté. Les visiteurs qui l'ont déjà fermée ne la revoient pas : pour la remontrer à tous, en créer une nouvelle.
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = idParam(event)
  const input = parseNewsInput(await adminBody(event), true)
  if (!Object.keys(input).length) throw createError({ statusCode: 400, statusMessage: 'Nothing to change.' })
  const entry = await withNews(async () => {
    const { items } = await loadNews()
    const index = items.findIndex((item) => item.id === id)
    if (index < 0) throw createError({ statusCode: 404, statusMessage: 'This entry does not exist.' })
    const updated = normalise({ ...items[index], ...input } as NewsEntry)
    items[index] = updated
    await saveNews(items, admin.userId)
    return updated
  })
  await audit(event, { action: 'news.update', targetType: 'news', targetId: entry.id, targetName: entry.title, details: { changed: Object.keys(input), published: entry.published } })
  return entry
})
