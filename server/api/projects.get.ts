export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const lim = await limitsFor(userId)

  // Les projets du compte, puis ceux où il est membre d'une équipe (avec son rôle)
  const roles = await accessibleProjects(userId)
  const all = await prisma.project.findMany({
    where: { id: { in: [...roles.keys()] } },
    orderBy: { updatedAt: 'desc' },
  })
  const rows = all.filter((row) => roles.get(row.id) === 'owner')

  const activity = await projectActivity(all.map((row) => ({ id: row.id, name: row.name })))

  return {
    projects: all.map((row) => toProject(row, activity.get(row.id), roles.get(row.id))),
    // L'usage et le quota sont ceux des projets du compte : les projets partagés comptent chez leur propriétaire
    usage: buildWorkspaceUsage(rows, activity, lim.storageQuotaBytes),
  }
})
