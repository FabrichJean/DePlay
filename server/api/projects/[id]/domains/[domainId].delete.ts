// Retire un domaine : le worker supprime sa configuration nginx et son certificat dans la minute
export default defineEventHandler(async (event) => {
  const project = await loadDomainProject(event, { write: true })
  const id = getRouterParam(event, 'domainId')
  const row = id ? await prisma.customDomain.findUnique({ where: { id } }) : null
  if (!row || row.projectId !== project.id) throw createError({ statusCode: 404, statusMessage: 'Domain not found' })
  await prisma.customDomain.delete({ where: { id: row.id } })
  activity(event, { action: 'domain.remove', targetType: 'project', targetId: project.id, targetName: project.name, details: { domain: row.domain } })
  return { ok: true }
})
