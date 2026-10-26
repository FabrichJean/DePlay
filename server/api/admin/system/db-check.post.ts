// Vérifie l'intégrité de la base SQLite (PRAGMA quick_check) sur demande
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const started = Date.now()
  const rows = await prisma.$queryRawUnsafe<{ quick_check: string }[]>('PRAGMA quick_check')
  const messages = rows.map((row) => row.quick_check)
  const ok = messages.length === 1 && messages[0] === 'ok'
  await audit(event, { action: 'system.db-check', targetType: 'system', details: { ok, milliseconds: Date.now() - started } })
  return { ok, messages: ok ? [] : messages.slice(0, 20), milliseconds: Date.now() - started }
})
