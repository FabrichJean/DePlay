// « Appliquer au projet » : les fichiers du dossier de travail remplacent les sources du projet, puis il est redéployé.
// Si les sources du projet ont changé depuis la dernière synchronisation (déploiement par la CLI, par exemple), elles seraient écrasées :
// la requête doit alors porter { overwrite: true }.
// Réservé aux projets uploadés : un projet Git se met à jour avec git push.
export default defineEventHandler(async (event) => {
  const userId = requireSessionUser(event).userId
  await assertNotPaused('uploads')

  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) {
    throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  }
  await assertAccess(project, userId, 'developer')
  // Les quotas sont ceux du propriétaire du projet, pas du membre qui agit
  const lim = await limitsFor(project.ownerId)
  assertActive(project)
  if (project.type === 'shell' || project.type === 'bucket') {
    throw createError({ statusCode: 400, statusMessage: project.type === 'bucket' ? 'A bucket is not deployed: manage its files from the Buckets page.' : 'A shell project is not deployed. Use “Deploy a folder” in its shell to deploy a folder as a new project.' })
  }

  if (project.source !== 'upload') {
    throw createError({ statusCode: 400, statusMessage: 'This project is deployed from Git: commit and push your changes, then redeploy.' })
  }
  if (!(await workspaceExists(project.id))) {
    throw createError({ statusCode: 404, statusMessage: 'There is no workspace for this project yet. Open the shell first.' })
  }
  const body = await readBody<{ overwrite?: boolean }>(event).catch(() => null)

  const inProgress = await prisma.deployment.findFirst({ where: { projectId: project.id, status: 'building' } })
  if (inProgress) {
    throw createError({ statusCode: 409, statusMessage: 'A deployment is already in progress' })
  }

  const result = await withExclusiveWorkspace(project.id, async () => {
    const meta = await readSyncMeta(project.id)
    if (!body?.overwrite && meta.projectHash && meta.projectHash !== (await projectSourceHash(project))) {
      throw createError({
        statusCode: 409,
        statusMessage: 'The project changed since your workspace was last synced (for example a CLI deploy). Pull its files first, or apply again to overwrite them.',
      })
    }

    const { files, totalBytes } = await readSourceFiles(workspaceDir(project.id), skippedAtRoot(project.preset))
    if (files.length === 0) {
      throw createError({ statusCode: 400, statusMessage: 'The workspace is empty' })
    }

    // Quota : l'ancienne version de ce projet est remplacée, elle ne compte donc pas
    const used = (await storageUsed(project.ownerId, project.id)) + project.outputBytes
    if (used + totalBytes > lim.storageQuotaBytes) {
      const message = `Storage limit reached: ${formatMegabytes(used)} used of ${formatMegabytes(lim.storageQuotaBytes)}.`
      throw createError({ statusCode: 413, statusMessage: message })
    }

    await replaceProjectFiles(project.name, files)
    // Le dossier de travail et le projet sont de nouveau identiques
    await writeSyncMeta(project.id, { projectHash: (await projectSourceHash(project)) ?? undefined, syncedAt: Date.now() })
    return { files, totalBytes }
  })
  const { files, totalBytes } = result

  const updated = await prisma.project.update({
    where: { id: project.id },
    data: { fileCount: files.length, sourceBytes: totalBytes, status: 'building' },
  })
  const deployment = await prisma.deployment.create({
    data: initialDeploymentData(updated, { source: 'upload', repository: '', fileCount: files.length }),
  })

  setResponseStatus(event, 201)
  return { id: deployment.id, projectId: project.id, fileCount: files.length }
})
