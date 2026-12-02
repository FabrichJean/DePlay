// Change la branche déployée d'un projet importé de GitHub (une branche saisie à l'import peut ne pas exister : « main » sur un dépôt en « master »).
// Le prochain déploiement, et le déploiement automatique, utilisent la nouvelle branche.
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  await assertAccess(project, userId, 'developer')
  assertActive(project)
  if (project.source !== 'git' || (project.type !== 'website' && project.type !== 'webservice')) {
    throw createError({ statusCode: 400, statusMessage: 'The branch can be changed on projects imported from a GitHub repository.' })
  }

  const body = await readBody<{ branch?: unknown }>(event)
  const branch = typeof body?.branch === 'string' ? body.branch.trim() : ''
  if (!/^[\w][\w./-]{0,99}$/.test(branch) || branch.includes('..') || branch.endsWith('/') || branch.endsWith('.lock')) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid branch name.' })
  }

  await prisma.project.update({ where: { id: project.id }, data: { branch } })
  return { branch }
})
