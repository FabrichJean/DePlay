// Dossiers du dossier de travail qui contiennent une application (Node, Python), avec les commandes proposées pour la déployer
export default defineEventHandler(async (event) => {
  const userId = requireSessionUser(event).userId

  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) {
    throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  }
  await assertAccess(project, userId, 'viewer')

  if (!(await workspaceExists(project.id))) return { folders: [] }
  return { folders: await findAppFolders(workspaceDir(project.id)) }
})
