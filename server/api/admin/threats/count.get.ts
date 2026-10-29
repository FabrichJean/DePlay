// Nombre de détections graves ouvertes (pastille de l'onglet Threats)
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  setResponseHeader(event, 'cache-control', 'no-store')
  const serious = await prisma.securityEvent.count({ where: { status: 'open', severity: { in: ['critical', 'high'] } } })
  return { serious }
})
