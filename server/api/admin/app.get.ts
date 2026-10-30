// Application mobile : réglages du téléchargement, versions déposées, chiffres de suivi
function sanitizeAndroidBuildStatus(status: AndroidBuildStatus): AndroidBuildStatus {
  if (status.status !== 'running' || !status.updatedAt) return status

  const updatedAtMs = Date.parse(status.updatedAt)
  if (Number.isNaN(updatedAtMs)) return status

  if (Date.now() - updatedAtMs > 120_000) {
    return {
      ...status,
      status: 'failed',
      phase: 'idle',
      progress: 100,
      message: 'Android build is no longer active. The previous log output is shown for reference.',
      updatedAt: new Date().toISOString(),
    }
  }

  return status
}

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const now = Date.now()
  const windows = { day: 24 * 60 * 60_000, week: 7 * 24 * 60 * 60_000, month: 30 * 24 * 60 * 60_000 } as const

  const [settings, releases, perRelease, completedPerRelease, buildStatusValue, ...recent] = await Promise.all([
    getAppSettings(),
    prisma.appRelease.findMany({ where: { platform: PLATFORM }, orderBy: { uploadedAt: 'desc' } }),
    prisma.appLink.groupBy({ by: ['releaseId'], _count: { _all: true }, _sum: { downloads: true } }),
    prisma.appLink.groupBy({ by: ['releaseId'], where: { completedAt: { not: null } }, _count: { _all: true } }),
    getSetting<AndroidBuildStatus>('androidBuildStatus', DEFAULT_ANDROID_BUILD_STATUS),
    ...Object.values(windows).map((span) => prisma.appLink.findMany({ where: { createdAt: { gte: new Date(now - span) } }, select: { sessionId: true, userId: true, downloads: true, completedAt: true } })),
  ])
  const buildStatus = sanitizeAndroidBuildStatus(buildStatusValue)
  const links = new Map(perRelease.map((row) => [row.releaseId, row]))
  const completed = new Map(completedPerRelease.map((row) => [row.releaseId, row._count._all]))

  const stats = Object.fromEntries(Object.keys(windows).map((name, index) => {
    const rows = recent[index]
    return [name, {
      links: rows.length,
      downloads: rows.filter((row) => row.downloads > 0).length,
      completed: rows.filter((row) => row.completedAt).length,
      sessions: new Set(rows.map((row) => row.sessionId)).size,
      accounts: new Set(rows.map((row) => row.userId).filter(Boolean)).size,
    }]
  }))

  return {
    settings,
    buildStatus,
    stats,
    storageBytes: releases.reduce((total, release) => total + release.bytes, 0),
    limits: { maxApkMb: Math.round(MAX_APK_BYTES / 1024 / 1024) },
    releases: releases.map((release) => ({
      id: release.id,
      versionName: release.versionName,
      versionCode: release.versionCode,
      fileName: release.fileName,
      bytes: release.bytes,
      sha256: release.sha256,
      notes: release.notes,
      published: release.published,
      uploadedBy: release.uploadedBy,
      uploadedAt: release.uploadedAt.toISOString(),
      publishedAt: release.publishedAt?.toISOString() ?? null,
      links: links.get(release.id)?._count._all ?? 0,
      downloads: links.get(release.id)?._sum.downloads ?? 0,
      completed: completed.get(release.id) ?? 0,
    })),
  }
})
