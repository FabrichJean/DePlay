import { randomBytes } from 'node:crypto'

const DURATIONS_MINUTES = [60, 24 * 60, 7 * 24 * 60, 30 * 24 * 60]

// Crée un lien public vers un fichier : { path, expiresInMinutes: 60 | 1440 | 10080 | 43200 | null (sans expiration) }
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const project = await loadBucket(event, userId, getRouterParam(event, 'id'))
  const body = (await readBody<{ path?: string, expiresInMinutes?: number | null }>(event).catch(() => null)) ?? {}

  const segments = parsePath(body.path, { allowEmpty: false })
  const info = await entryStat(project.id, segments)
  if (!info) throw createError({ statusCode: 404, statusMessage: 'This file does not exist.' })
  if (!info.isFile()) throw createError({ statusCode: 400, statusMessage: 'Only files can be shared. Download a folder as a zip instead.' })

  const minutes = body.expiresInMinutes ?? null
  if (minutes !== null && !DURATIONS_MINUTES.includes(minutes)) {
    throw createError({ statusCode: 400, statusMessage: 'Choose 1 hour, 1 day, 7 days, 30 days or no expiry.' })
  }

  await prisma.bucketShare.deleteMany({ where: { projectId: project.id, expiresAt: { lt: new Date() } } })
  if ((await prisma.bucketShare.count({ where: { projectId: project.id } })) >= BUCKET_MAX_SHARES) {
    throw createError({ statusCode: 409, statusMessage: `A bucket has ${BUCKET_MAX_SHARES} public links at most. Remove some first.` })
  }

  const row = await prisma.bucketShare.create({
    data: {
      token: randomBytes(24).toString('base64url'),
      projectId: project.id,
      ownerId: project.ownerId ?? userId,
      path: joinPath(segments),
      expiresAt: minutes ? new Date(Date.now() + minutes * 60 * 1000) : null,
    },
  })
  const origin = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin
  setResponseStatus(event, 201)
  return { id: row.id, path: row.path, url: `${origin}/s/${row.token}`, expiresAt: row.expiresAt?.toISOString() ?? null, downloads: 0, createdAt: row.createdAt.toISOString() }
})
