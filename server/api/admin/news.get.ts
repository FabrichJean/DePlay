// Nouveautés de la barre latérale, brouillons compris
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { items, stored } = await loadNews()
  return { items: sortNews(items), stored, icons: NEWS_ICONS, max: NEWS_MAX_ENTRIES }
})
