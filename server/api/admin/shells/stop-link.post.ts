// Ferme un lien public d'aperçu (https://<nom>.fabrich.site) avant son échéance
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const body = await adminBody(event)
  const slug = text(body.slug, 'slug', { required: true, max: 64 })
  if (!/^[a-z0-9-]+$/.test(slug)) throw createError({ statusCode: 400, statusMessage: 'Invalid link name.' })

  const answer = await sendCommand('shell', 'stop-link', { slug }, admin.userId)
  await audit(event, { action: 'shell.stop-link', targetType: 'link', targetId: slug, targetName: slug, details: { ok: answer.ok, result: answer.result } })
  if (!answer.ok) throw createError({ statusCode: answer.timedOut ? 504 : 404, statusMessage: answer.result })
  return { ok: true, result: answer.result }
})
