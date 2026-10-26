// Retire une nouveauté
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = idParam(event)
  const removed = await withNews(async () => {
    const { items } = await loadNews()
    const entry = items.find((item) => item.id === id)
    if (!entry) throw createError({ statusCode: 404, statusMessage: 'This entry does not exist.' })
    await saveNews(items.filter((item) => item.id !== id), admin.userId)
    return entry
  })
  await audit(event, { action: 'news.delete', targetType: 'news', targetId: removed.id, targetName: removed.title, details: { date: removed.date } })
  return { ok: true }
})
