// Vérification du jeton par la CLI (deplay login / whoami)
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const lim = await limitsFor(userId)
  const [projects, used] = await Promise.all([
    prisma.project.count({ where: { ownerId: userId } }),
    storageUsed(userId),
  ])

  return {
    userId,
    token: event.context.apiToken?.name ?? null,
    shell: event.context.apiToken?.allowShell ?? false,
    projects,
    storage: { used, quota: lim.storageQuotaBytes },
  }
})
