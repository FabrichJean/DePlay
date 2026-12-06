// Active ou désactive le déploiement automatique. La première activation crée le secret du webhook et le renvoie une seule fois.
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  assertOwner(project, userId)
  assertActive(project)
  if (project.source !== 'git' || (project.type !== 'website' && project.type !== 'webservice')) {
    throw createError({ statusCode: 400, statusMessage: 'Automatic deployment needs a project imported from a GitHub repository.' })
  }

  const body = await readBody<{ autoDeploy?: unknown }>(event)
  if (typeof body?.autoDeploy !== 'boolean') throw createError({ statusCode: 400, statusMessage: 'autoDeploy must be true or false' })

  let secret = ''
  const data: { autoDeploy: boolean, webhookSecret?: string } = { autoDeploy: body.autoDeploy }
  if (body.autoDeploy && !project.webhookSecret) {
    secret = newWebhookSecret()
    data.webhookSecret = sealSecret(secret)
  }
  await prisma.project.update({ where: { id: project.id }, data })
  activity(event, { action: 'project.autodeploy', targetType: 'project', targetId: project.id, targetName: project.name, details: { autoDeploy: body.autoDeploy, secretCreated: Boolean(secret) } })
  return { autoDeploy: body.autoDeploy, webhookUrl: webhookUrl(event, project.id), secret }
})
