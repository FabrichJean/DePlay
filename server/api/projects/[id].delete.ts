// Supprime un projet, ses déploiements et ses fichiers stockés
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)

  const id = getRouterParam(event, 'id')
  const row = id ? await prisma.project.findUnique({ where: { id } }) : null

  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  }
  assertOwner(row, userId)

  // Le dossier de travail du shell part avec le projet, mais pas pendant qu'un terminal l'utilise
  if (await workspaceInUse(row.id)) {
    throw createError({ statusCode: 409, statusMessage: 'Close the shell before deleting this project.' })
  }

  await prisma.deployment.deleteMany({ where: { projectId: row.id } })
  await prisma.project.delete({ where: { id: row.id } })
  await removeProjectFiles(row.name)
  await removeWorkspace(row.id)
  if (row.type === 'bucket') await removeBucket(row.id)

  setResponseStatus(event, 204)
  return null
})
