// Relance le build d'un projet. Pour un dépôt privé, le jeton GitHub du propriétaire n'est pas utilisé : seul un dépôt public ou un envoi de fichiers peut être reconstruit.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)

  const project = await prisma.project.findUnique({ where: { id } })
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  if (project.type === 'shell' || project.type === 'bucket') throw createError({ statusCode: 400, statusMessage: 'This project type is not deployed.' })
  if (project.status === 'suspended') throw createError({ statusCode: 409, statusMessage: 'The project is suspended.' })
  if (await prisma.deployment.findFirst({ where: { projectId: id, status: 'building' } })) {
    throw createError({ statusCode: 409, statusMessage: 'A deployment is already in progress.' })
  }

  const deployment = await prisma.deployment.create({
    data: initialDeploymentData(project, {
      source: project.source === 'upload' ? 'upload' : 'git',
      repository: project.repository,
      fileCount: project.fileCount,
      cloneToken: null,
    }),
  })
  await prisma.project.update({ where: { id }, data: { status: 'building' } })
  await audit(event, { action: 'project.redeploy', targetType: 'project', targetId: id, targetName: project.name, details: { deployment: deployment.id } })
  return { ok: true, deploymentId: deployment.id }
})
