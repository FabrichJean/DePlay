// Supprime un projet, ses déploiements et ses fichiers stockés
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)

  const id = getRouterParam(event, 'id')
  const row = id ? await prisma.project.findUnique({ where: { id } }) : null

  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  }
  assertOwner(row, userId)
  assertActive(row)

  // Le dossier de travail du shell part avec le projet, mais pas pendant qu'un terminal l'utilise
  if (await workspaceInUse(row.id)) {
    throw createError({ statusCode: 409, statusMessage: 'Close the shell before deleting this project.' })
  }

  await deleteProjectCompletely(row)
  activity(event, { action: 'project.delete', targetType: 'project', targetId: row.id, targetName: row.name, details: { type: row.type, source: row.source, repository: row.repository } })

  setResponseStatus(event, 204)
  return null
})
