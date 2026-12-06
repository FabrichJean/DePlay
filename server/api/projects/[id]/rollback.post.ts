// Retour arrière : republie une version déjà construite (sans nouveau build). Crée un déploiement que le worker traite comme les autres.
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  await assertNotPaused('builds')
  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  await assertAccess(project, userId, 'developer')
  assertActive(project)
  if (project.type !== 'website' && project.type !== 'webservice') {
    throw createError({ statusCode: 400, statusMessage: 'Only websites and web services can be rolled back.' })
  }

  const body = await readBody<{ deploymentId?: unknown }>(event)
  const targetId = typeof body?.deploymentId === 'string' ? body.deploymentId : ''
  const target = targetId ? await prisma.deployment.findUnique({ where: { id: targetId } }) : null
  if (!target || target.projectId !== project.id) throw createError({ statusCode: 404, statusMessage: 'Deployment not found' })
  if (target.status !== 'deployed' || !target.buildDir) {
    throw createError({ statusCode: 409, statusMessage: 'The files of this version are no longer kept, so it cannot be restored. Redeploy instead.' })
  }
  const current = await prisma.deployment.findFirst({ where: { projectId: project.id, status: 'deployed' }, orderBy: { createdAt: 'desc' } })
  if (current?.id === target.id) throw createError({ statusCode: 409, statusMessage: 'This version is already the one that is live.' })
  const busy = await prisma.deployment.findFirst({ where: { projectId: project.id, status: 'building' } })
  if (busy) throw createError({ statusCode: 409, statusMessage: 'A deployment is already in progress for this project.' })

  const deployment = await prisma.deployment.create({
    data: initialDeploymentData(project, {
      source: project.source === 'upload' ? 'upload' : 'git',
      repository: project.repository,
      fileCount: project.fileCount,
      trigger: 'rollback',
      rollbackOf: target.id,
      commit: target.commit,
      branch: target.branch,
      origin: `Rolling back to the version deployed on ${target.deployedAt}${target.commit ? ` (commit ${target.commit})` : ''}.`,
    }),
  })
  await prisma.project.update({ where: { id: project.id }, data: { status: 'building' } })

  activity(event, { action: 'deployment.rollback', targetType: 'project', targetId: project.id, targetName: project.name, details: { deploymentId: deployment.id, restoredFrom: target.id, commit: target.commit } })
  setResponseStatus(event, 201)
  return { id: deployment.id, projectId: project.id }
})
