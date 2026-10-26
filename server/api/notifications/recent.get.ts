// Dernières notifications du compte et leur état d'envoi
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const rows = await prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 15 })
  return {
    notifications: rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      level: row.level,
      title: row.title,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      // Résumé par canal (« email: sent »), sans détail technique
      channels: (() => { try { return Object.entries(JSON.parse(row.result || '{}') as Record<string, string>).map(([name, state]) => ({ name, ok: state === 'sent' })) } catch { return [] } })(),
    })),
  }
})
