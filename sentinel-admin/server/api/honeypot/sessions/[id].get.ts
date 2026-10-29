// Transcription complète d'une session : chaque commande tapée, dans l'ordre, avec notre réponse.
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') || ''
  const row = await prisma.honeypotSession.findUnique({ where: { id }, include: { commands: { orderBy: { index: 'asc' } } } })
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  return {
    id: row.id, sessionId: row.sessionId, ip: row.ip, clientBanner: row.clientBanner, user: row.user,
    startedAt: row.startedAt.toISOString(), endedAt: row.endedAt?.toISOString() ?? null, status: row.status,
    authTries: row.authTries, passwords: (() => { try { return JSON.parse(row.passwords) } catch { return [] } })(),
    commands: row.commands.map((c) => ({ index: c.index, kind: c.kind, command: c.command, response: c.response, at: c.at.toISOString() })),
  }
})
