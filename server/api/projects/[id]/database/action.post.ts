// Demande une action au worker : sauvegarde, nouveau mot de passe, ou restauration d'une sauvegarde
export default defineEventHandler(async (event) => {
  const project = await loadDatabaseProject(event, { write: true })
  const row = await loadDatabase(project.id)
  const body = await readBody<{ action?: unknown, backup?: unknown, confirm?: unknown } | null>(event)
  const action = body?.action
  if (action === 'backup' || action === 'rotate') {
    await requestDatabaseAction(row, action)
  } else if (action === 'restore') {
    if (body?.confirm !== project.name) throw createError({ statusCode: 400, statusMessage: 'Type the name of the project to confirm.' })
    const backup = await findBackup(row.id, body?.backup)
    await requestDatabaseAction(row, `restore:${backup.name}`)
  } else {
    throw createError({ statusCode: 400, statusMessage: 'Unknown action.' })
  }
  activity(event, { action: `database.${action}`, targetType: 'project', targetId: project.id, targetName: project.name, details: action === 'restore' ? { backup: body?.backup } : {} })
  setResponseStatus(event, 202)
  return { ok: true }
})
