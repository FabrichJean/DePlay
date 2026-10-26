import { randomBytes } from 'node:crypto'
import type { NewsEntry } from '../../../types/news'

// Ajoute une nouveauté (en tête de sa date)
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const input = parseNewsInput(await adminBody(event), false)
  const entry = await withNews(async () => {
    const { items } = await loadNews()
    if (items.length >= NEWS_MAX_ENTRIES) throw createError({ statusCode: 400, statusMessage: `The list is full (${NEWS_MAX_ENTRIES} entries). Delete an old one first.` })
    const created = normalise({ id: `n-${randomBytes(5).toString('hex')}`, ...input } as NewsEntry)
    await saveNews([created, ...items], admin.userId)
    return created
  })
  await audit(event, { action: 'news.create', targetType: 'news', targetId: entry.id, targetName: entry.title, details: { published: entry.published, date: entry.date } })
  return entry
})
