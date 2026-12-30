// Supprime la base du service. Le nom du projet est exigé ici aussi : la confirmation n'est pas qu'un décor de l'interface.
export default defineEventHandler(async (event) => {
  const project = await loadDatabaseProject(event, { write: true })
  const row = await loadDatabase(project.id)
  const body = await readBody<{ confirm?: unknown } | null>(event)
  if (body?.confirm !== project.name) throw createError({ statusCode: 400, statusMessage: 'Type the name of the project to confirm.' })
  await prisma.database.update({ where: { id: row.id }, data: { status: 'deleting', requested: '' } })
  activity(event, { action: 'database.delete', targetType: 'project', targetId: project.id, targetName: project.name })
  setResponseStatus(event, 202)
  return { ok: true }
})
