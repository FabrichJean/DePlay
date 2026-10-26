// Déploiement automatique (webhook GitHub) : état du projet, adresse à coller dans GitHub, dernières livraisons
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  assertOwner(project, userId)

  const supported = project.source === 'git' && (project.type === 'website' || project.type === 'webservice')
  const deliveries = supported
    ? await prisma.webhookDelivery.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' }, take: 10 })
    : []

  return {
    supported,
    autoDeploy: project.autoDeploy,
    repository: project.repository,
    branch: project.branch,
    webhookUrl: supported ? webhookUrl(event, project.id) : '',
    secretSet: Boolean(project.webhookSecret),
    deliveries: deliveries.map((row) => ({
      id: row.id,
      event: row.event,
      ref: row.ref,
      commit: row.commit,
      outcome: row.outcome,
      detail: row.detail,
      createdAt: row.createdAt.toISOString(),
    })),
  }
})
