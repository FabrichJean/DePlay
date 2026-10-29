export default defineEventHandler(async () => {
  const rows = await prisma.ignoreRule.findMany({ orderBy: { createdAt: 'desc' } })
  return { items: rows }
})
