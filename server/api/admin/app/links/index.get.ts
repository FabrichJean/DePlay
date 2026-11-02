import type { Prisma } from '@prisma/client'

const STATES = ['all', 'active', 'downloaded', 'completed', 'expired', 'revoked'] as const

// Suivi : un lien émis = une ligne. État vu de l'administration :
//   revoked (retiré) > completed (fichier envoyé en entier) > downloaded (commencé, pas fini) > expired (jamais utilisé, périmé) > active
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { page, pageSize, skip } = pageOf(event, 25)
  const query = getQuery(event)
  const state = queryChoice(event, 'state', STATES, 'all')
  const who = queryChoice(event, 'who', ['all', 'account', 'visitor', 'shared'] as const, 'all')
  const userId = typeof query.user === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(query.user) ? query.user : ''
  const releaseId = typeof query.release === 'string' && /^[A-Za-z0-9]{1,40}$/.test(query.release) ? query.release : ''
  const ip = typeof query.ip === 'string' ? query.ip.trim().slice(0, 64) : ''
  const now = new Date()

  const where: Prisma.AppLinkWhereInput[] = []
  if (state === 'revoked') where.push({ revokedAt: { not: null } })
  if (state === 'completed') where.push({ revokedAt: null, completedAt: { not: null } })
  if (state === 'downloaded') where.push({ revokedAt: null, completedAt: null, downloads: { gt: 0 } })
  if (state === 'expired') where.push({ revokedAt: null, completedAt: null, downloads: 0, noExpiry: false, expiresAt: { lte: now } })
  if (state === 'active') where.push({ revokedAt: null, completedAt: null, downloads: 0, OR: [{ noExpiry: true }, { expiresAt: { gt: now } }] })
  if (who === 'account') where.push({ shared: false, NOT: { userId: '' } })
  if (who === 'visitor') where.push({ shared: false, userId: '' })
  if (who === 'shared') where.push({ shared: true })
  if (userId) where.push({ userId })
  if (releaseId) where.push({ releaseId })
  if (ip) where.push({ ip: { contains: ip } })

  const filter: Prisma.AppLinkWhereInput = where.length ? { AND: where } : {}
  const [rows, total] = await Promise.all([
    prisma.appLink.findMany({ where: filter, orderBy: { createdAt: 'desc' }, skip, take: pageSize }),
    prisma.appLink.count({ where: filter }),
  ])
  const [users, releases] = await Promise.all([
    getUserSummaries(event, [...new Set(rows.map((row) => row.userId).filter(Boolean))]),
    prisma.appRelease.findMany({ where: { id: { in: [...new Set(rows.map((row) => row.releaseId))] } }, select: { id: true, versionName: true } }),
  ])
  const versions = new Map(releases.map((release) => [release.id, release.versionName]))

  return {
    page,
    pageSize,
    total,
    items: rows.map((row) => {
      const user = row.userId ? users.get(row.userId) : null
      const expired = !row.noExpiry && row.expiresAt <= now
      const status = row.revokedAt ? 'revoked' : row.completedAt ? 'completed' : row.shared && expired ? 'expired' : row.shared && row.maxDownloads !== null && row.downloads >= row.maxDownloads ? 'exhausted' : row.downloads > 0 ? 'downloaded' : expired ? 'expired' : 'active'
      return {
        id: row.id,
        status,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.noExpiry ? null : row.expiresAt.toISOString(),
        shared: row.shared,
        label: row.label,
        createdBy: row.createdBy,
        maxDownloads: row.maxDownloads,
        version: versions.get(row.releaseId) ?? 'deleted',
        user: row.userId ? { id: row.userId, name: user?.name ?? row.userId, email: user?.email ?? '' } : null,
        ip: row.ip,
        ...parseAgent(row.agent),
        downloads: row.downloads,
        firstDownloadAt: row.firstDownloadAt?.toISOString() ?? null,
        completedAt: row.completedAt?.toISOString() ?? null,
        revokedAt: row.revokedAt?.toISOString() ?? null,
        revokedBy: row.revokedBy,
      }
    }),
  }
})
