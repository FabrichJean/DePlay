// Lien public vers un fichier d'un bucket : https://<plateforme>/s/<jeton>[?download=1]
// Ouvert à tous : le jeton aléatoire est la seule clé. Le fichier est servi avec des en-têtes qui empêchent toute exécution (voir serveBucketFile).
const attempts = new Map<string, number[]>()
const MAX_PER_MINUTE = 240

function limited(ip: string): boolean {
  const now = Date.now()
  const recent = (attempts.get(ip) ?? []).filter((time) => now - time < 60_000)
  recent.push(now)
  attempts.set(ip, recent)
  if (attempts.size > 5000) for (const [key, times] of attempts) if (times.every((time) => now - time > 60_000)) attempts.delete(key)
  return recent.length > MAX_PER_MINUTE
}

const notFound = () => createError({ statusCode: 404, statusMessage: 'This link does not exist or has expired.' })

export default defineEventHandler(async (event) => {
  const ip = getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'
  if (limited(ip)) throw createError({ statusCode: 429, statusMessage: 'Too many requests. Try again in a minute.' })

  const token = getRouterParam(event, 'token') ?? ''
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) throw notFound()

  const share = await prisma.bucketShare.findUnique({ where: { token } })
  if (!share) throw notFound()
  if (share.expiresAt && share.expiresAt < new Date()) {
    await prisma.bucketShare.delete({ where: { id: share.id } }).catch(() => {})
    throw notFound()
  }
  const project = await prisma.project.findUnique({ where: { id: share.projectId } })
  if (!project || project.type !== 'bucket') throw notFound()
  // Un bucket suspendu par l'administration ne sert plus ses liens publics
  if (project.status === 'suspended' && project.suspendedAt) throw notFound()

  const segments = parsePath(share.path, { allowEmpty: false })
  const info = await entryStat(project.id, segments)
  if (!info?.isFile()) throw notFound()

  // Un téléchargement compte une fois (pas à chaque reprise ou morceau de vidéo)
  const range = getRequestHeader(event, 'range')
  if (!range || /^bytes=0-/.test(range)) {
    await prisma.bucketShare.update({ where: { id: share.id }, data: { downloads: { increment: 1 } } }).catch(() => {})
  }

  return await serveBucketFile(event, absolutePath(project.id, segments), info, {
    name: segments[segments.length - 1],
    disposition: getQuery(event).download === '1' ? 'attachment' : 'inline',
    publicLink: true,
  })
})
