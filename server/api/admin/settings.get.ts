// Réglages de la plateforme : annonce, pauses, limites par défaut, administrateurs
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const [announcement, controls, updated, accounts] = await Promise.all([
    getAnnouncement(),
    getControls(),
    prisma.platformSetting.findMany({ select: { key: true, updatedAt: true, updatedBy: true } }),
    prisma.account.findMany({ where: { OR: [{ suspendedAt: { not: null } }, { shellDisabled: true }, { linksDisabled: true }, { storageQuotaMb: { not: null } }, { maxWebServices: { not: null } }, { maxShellProjects: { not: null } }, { maxBuckets: { not: null } }, { maxBuilds: { not: null } }] }, select: { userId: true } }),
  ])

  const ids = (process.env.DEPLAY_ADMIN_IDS ?? '').split(',').map((value) => value.trim()).filter(Boolean)
  const emails = (process.env.DEPLAY_ADMIN_EMAILS ?? '').split(',').map((value) => value.trim()).filter(Boolean)
  const adminUsers = await getUserSummaries(event, [admin.userId, ...ids])

  return {
    announcement,
    controls,
    updated: Object.fromEntries(updated.map((row) => [row.key, { at: row.updatedAt.toISOString(), by: row.updatedBy }])),
    limits: {
      storageQuotaMb: Math.round(limits.storageQuotaBytes / 1024 / 1024),
      maxConcurrentBuilds: limits.maxConcurrentBuilds,
      maxBuildsPerUser: limits.maxBuildsPerUser,
      maxWebServicesPerUser: limits.maxWebServicesPerUser,
      maxShellProjectsPerUser: limits.maxShellProjectsPerUser,
      maxBucketsPerUser: limits.maxBucketsPerUser,
      maxBucketFileMb: Math.round(limits.maxBucketFileBytes / 1024 / 1024),
      maxBucketFiles: limits.maxBucketFiles,
      webServiceMemory: limits.webServiceMemory,
      webServiceCpus: limits.webServiceCpus,
      dockerImageMaxMb: Math.round(limits.dockerImageMaxBytes / 1024 / 1024),
      dockerWritableMaxMb: Math.round(limits.dockerWritableMaxBytes / 1024 / 1024),
    },
    accountsWithOverrides: accounts.length,
    admins: {
      ids: ids.map((id) => ({ id, user: adminUsers.get(id) ? { name: adminUsers.get(id)!.name, email: adminUsers.get(id)!.email, twoFactor: adminUsers.get(id)!.twoFactor } : null })),
      emails,
      you: admin.userId,
    },
  }
})
