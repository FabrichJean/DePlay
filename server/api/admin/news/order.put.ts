// Réordonne les nouvelles (glisser-déposer) : le corps contient tous les identifiants, dans le nouvel ordre
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const body = await adminBody(event)
  const ids = await withNews(async () => {
    const { items } = await loadNews()
    const ordered = applyOrder(items, body.ids)
    await saveNews(ordered, admin.userId)
    return ordered.map((item) => item.id)
  })
  await audit(event, { action: 'news.reorder', targetType: 'news', details: { ids } })
  return { ok: true }
})
