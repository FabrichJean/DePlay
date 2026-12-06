// Événements que seul le navigateur connaît (échec de la liaison GitHub, par exemple). Liste fermée : rien d'autre n'est accepté,
// et seuls un code et un court message sont gardés.
const ALLOWED = ['github.connect.failed', 'github.connect.started', 'github.connect.completed'] as const

export default defineEventHandler(async (event) => {
  requireSessionUser(event)
  const body = await readBody<{ action?: unknown, code?: unknown, message?: unknown }>(event).catch(() => null)
  const action = typeof body?.action === 'string' ? body.action : ''
  if (!ALLOWED.includes(action as (typeof ALLOWED)[number])) throw createError({ statusCode: 400, statusMessage: 'Unknown event' })
  activity(event, {
    action,
    targetType: 'github',
    details: { code: typeof body?.code === 'string' ? body.code.slice(0, 80) : '', message: typeof body?.message === 'string' ? body.message.slice(0, 200) : '' },
  })
  setResponseStatus(event, 204)
  return null
})
