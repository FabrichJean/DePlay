// Modifie l'annonce et les pauses de la plateforme
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const body = await adminBody(event)
  const changes: Record<string, unknown> = {}

  if (body.announcement !== undefined) {
    const input = body.announcement as Record<string, unknown> | null
    if (input === null || typeof input !== 'object') throw createError({ statusCode: 400, statusMessage: 'announcement must be an object.' })
    const value: Announcement = {
      enabled: optionalBool(input.enabled, 'announcement.enabled') ?? false,
      level: oneOf(input.level, 'announcement.level', ['info', 'warning', 'danger'] as const, 'info'),
      text: text(input.text, 'announcement.text', { max: 400 }),
    }
    if (value.enabled && !value.text) throw createError({ statusCode: 400, statusMessage: 'An announcement needs a text.' })
    await setSetting('announcement', value, admin.userId)
    changes.announcement = value
  }

  if (body.controls !== undefined) {
    const input = body.controls as Record<string, unknown> | null
    if (input === null || typeof input !== 'object') throw createError({ statusCode: 400, statusMessage: 'controls must be an object.' })
    const value: Controls = {
      buildsPaused: optionalBool(input.buildsPaused, 'controls.buildsPaused') ?? false,
      shellsPaused: optionalBool(input.shellsPaused, 'controls.shellsPaused') ?? false,
      uploadsPaused: optionalBool(input.uploadsPaused, 'controls.uploadsPaused') ?? false,
      message: text(input.message, 'controls.message', { max: 300 }),
    }
    await setSetting('controls', value, admin.userId)
    changes.controls = value
  }

  if (!Object.keys(changes).length) throw createError({ statusCode: 400, statusMessage: 'Nothing to change.' })
  await audit(event, { action: 'settings.update', targetType: 'settings', targetName: Object.keys(changes).join(', '), details: changes })
  return { ok: true }
})
