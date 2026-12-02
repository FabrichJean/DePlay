// Historique des déploiements d'un projet, avec ce qui peut être restauré (retour arrière)
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  await assertAccess(project, userId, 'viewer')

  const rows = await prisma.deployment.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' }, take: 30 })
  const current = rows.find((row) => row.status === 'deployed')
  const deployable = (project.type === 'website' || project.type === 'webservice') && !(project.status === 'suspended' && project.suspendedAt)

  return {
    kept: project.type === 'webservice' ? limits.serviceReleasesKept : limits.releasesKept,
    deployments: rows.map((row) => {
      const build = (() => { try { return JSON.parse(row.build || '{}') as { trigger?: string, rollbackOf?: string } } catch { return {} } })()
      return {
        id: row.id,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        deployedAt: row.deployedAt,
        duration: row.duration,
        commit: row.commit,
        branch: row.branch,
        url: row.url,
        trigger: build.rollbackOf ? 'rollback' : build.trigger === 'webhook' ? 'webhook' : 'manual',
        rollbackOf: build.rollbackOf ?? '',
        current: row.id === current?.id,
        // Restaurable : déployé avec succès, pas la version en ligne, et ses fichiers sont encore là (le worker les efface au-delà des versions gardées)
        canRollback: deployable && row.status === 'deployed' && row.id !== current?.id && Boolean(row.buildDir),
      }
    }),
  }
})
