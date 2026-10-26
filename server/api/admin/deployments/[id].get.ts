// Détail d'un déploiement : étapes et journal du build (les valeurs des variables n'y figurent jamais)
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const row = await prisma.deployment.findUnique({ where: { id } })
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Deployment not found' })

  const parse = (json: string, fallback: unknown) => { try { return JSON.parse(json) } catch { return fallback } }
  const project = row.projectId ? await prisma.project.findUnique({ where: { id: row.projectId }, select: { id: true, name: true, ownerId: true } }) : null
  const owner = project?.ownerId ? await getUserSummary(event, project.ownerId).catch(() => null) : null
  return {
    id: row.id,
    projectId: row.projectId,
    project: project?.name ?? row.name,
    owner: owner ? { id: owner.id, name: owner.name, email: owner.email } : null,
    status: row.status === 'building' && !row.claimedAt ? 'queued' : row.status,
    branch: row.branch,
    commit: row.commit,
    duration: row.duration,
    url: row.url,
    createdAt: row.createdAt.toISOString(),
    claimedAt: row.claimedAt?.toISOString() ?? null,
    steps: parse(row.steps, []),
    logs: parse(row.logs, []),
    build: parse(row.build, {}),
  }
})
