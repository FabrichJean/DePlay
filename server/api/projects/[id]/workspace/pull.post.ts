// « Récupérer du projet » : le dossier de travail devient identique aux sources actuelles du projet
// (par exemple après un déploiement par la CLI). Les modifications du dossier de travail qui n'ont pas été appliquées sont perdues ;
// node_modules et .git sont conservés. Réservé aux projets uploadés.
export default defineEventHandler(async (event) => {
  const userId = requireSessionUser(event).userId

  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) {
    throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  }
  await assertAccess(project, userId, 'developer')
  assertActive(project)
  if (project.type === 'shell' || project.type === 'bucket') {
    throw createError({ statusCode: 400, statusMessage: project.type === 'bucket' ? 'A bucket is not deployed: manage its files from the Buckets page.' : 'A shell project is not deployed. Use “Deploy a folder” in its shell to deploy a folder as a new project.' })
  }

  if (project.source !== 'upload') {
    throw createError({ statusCode: 400, statusMessage: 'This project is deployed from Git: use git pull in the shell.' })
  }
  if (!(await workspaceExists(project.id))) {
    throw createError({ statusCode: 404, statusMessage: 'There is no workspace for this project yet. Open the shell first.' })
  }

  const fileCount = await withExclusiveWorkspace(project.id, async () => {
    const count = await mirrorProjectIntoWorkspace(project).catch((error) => {
      if ((error as { statusCode?: number }).statusCode) throw error
      throw createError({ statusCode: 500, statusMessage: `Could not update the workspace: ${(error as Error).message}` })
    })
    await writeSyncMeta(project.id, { projectHash: (await projectSourceHash(project)) ?? undefined, syncedAt: Date.now() })
    return count
  })

  return { fileCount }
})
