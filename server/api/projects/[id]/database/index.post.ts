// Crée la base MySQL du service. Le worker prépare l'instance et relance le service avec ses variables.
export default defineEventHandler(async (event) => {
  const project = await loadDatabaseProject(event, { write: true })
  const ownerId = project.ownerId!
  // Même transaction pour le compte et la création : des demandes simultanées ne dépassent pas les limites
  const row = await prisma.$transaction(async (tx) => {
    const existing = await tx.database.findUnique({ where: { projectId: project.id } })
    // Une création qui a échoué n'a jamais contenu de données : on la relance
    if (existing && existing.status === 'error' && !existing.initializedAt) {
      return tx.database.update({ where: { id: existing.id }, data: { status: 'creating', error: '' } })
    }
    if (existing) throw createError({ statusCode: 409, statusMessage: existing.status === 'deleting' ? 'The previous database is still being deleted. Try again in a moment.' : 'This service already has a database.' })
    if (!isAdminId(ownerId) && (await tx.database.count({ where: { ownerId } })) >= limits.maxDatabasesPerUser) {
      throw createError({ statusCode: 409, statusMessage: `An account can have ${limits.maxDatabasesPerUser} database${limits.maxDatabasesPerUser > 1 ? 's' : ''} at most.` })
    }
    if ((await tx.database.count()) >= limits.maxDatabasesPlatform) {
      throw createError({ statusCode: 503, statusMessage: 'The server has no room for another database right now.' })
    }
    return tx.database.create({ data: { projectId: project.id, ownerId } })
  })
  activity(event, { action: 'database.create', targetType: 'project', targetId: project.id, targetName: project.name })
  setResponseStatus(event, 201)
  return { database: databaseView(row) }
})
