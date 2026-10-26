import { isIP } from 'node:net'

// Bloque une adresse IP du serveur de shell pour une durée donnée, ou la débloque
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const body = await adminBody(event)
  const ip = text(body.ip, 'ip', { required: true, max: 64 })
  if (!isIP(ip)) throw createError({ statusCode: 400, statusMessage: 'This is not an IP address.' })
  const action = oneOf(body.action, 'action', ['ban', 'unban'] as const)
  const minutes = action === 'ban' ? optionalInt(body.minutes ?? 60, 'minutes', 1, 7 * 24 * 60) : null

  const answer = await sendCommand('shell', action === 'ban' ? 'ban-ip' : 'unban-ip', { ip, minutes }, admin.userId)
  await audit(event, { action: `shell.${action}-ip`, targetType: 'ip', targetId: ip, targetName: ip, details: { minutes, ok: answer.ok } })
  if (!answer.ok) throw createError({ statusCode: answer.timedOut ? 504 : 409, statusMessage: answer.result })
  return { ok: true, result: answer.result }
})
