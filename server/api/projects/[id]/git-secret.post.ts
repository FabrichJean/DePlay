// Crée un nouveau secret de webhook (l'ancien cesse de fonctionner) et le renvoie une seule fois
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  assertOwner(project, userId)
  assertActive(project)
  if (project.source !== 'git') throw createError({ statusCode: 400, statusMessage: 'Automatic deployment needs a project imported from a GitHub repository.' })

  const secret = newWebhookSecret()
  await prisma.project.update({ where: { id: project.id }, data: { webhookSecret: sealSecret(secret) } })
  return { webhookUrl: webhookUrl(event, project.id), secret }
})
