import { randomBytes } from 'node:crypto'

const MAX_MINUTES = 3650 * 24 * 60

// Crée un lien de téléchargement partagé : valable de quelques minutes à plusieurs jours, ou sans expiration, avec un nombre d'usages
// choisi (ou illimité). Il n'est pas lié à un navigateur : on peut l'envoyer à quelqu'un. L'adresse n'est montrée qu'à la création
// (seule son empreinte est conservée) ; le lien se retire à tout moment dans le suivi.
//   { releaseId?, expiresInMinutes: number | null (null : sans expiration), maxDownloads: number | null (null : illimité), label? }
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const body = await adminBody(event)

  const releaseId = typeof body.releaseId === 'string' && /^[A-Za-z0-9]{1,40}$/.test(body.releaseId) ? body.releaseId : ''
  const release = releaseId ? await prisma.appRelease.findUnique({ where: { id: releaseId } }) : await publishedRelease()
  if (!release || release.platform !== PLATFORM) throw createError({ statusCode: 404, statusMessage: releaseId ? 'This version does not exist.' : 'No version is published. Choose a version.' })

  const minutes = optionalInt(body.expiresInMinutes, 'expiresInMinutes', 5, MAX_MINUTES)
  const maxDownloads = optionalInt(body.maxDownloads, 'maxDownloads', 1, 1_000_000)
  const label = text(body.label, 'label', { max: 80 })
  const noExpiry = body.expiresInMinutes === null || body.expiresInMinutes === undefined
  if (!noExpiry && minutes === undefined) throw createError({ statusCode: 400, statusMessage: 'Choose how long the link stays valid.' })

  const token = randomBytes(32).toString('base64url')
  const expiresAt = noExpiry ? new Date('2099-12-31T23:59:59Z') : new Date(Date.now() + (minutes as number) * 60_000)
  const link = await prisma.appLink.create({
    data: { releaseId: release.id, tokenHash: sha256(token), sessionId: '', shared: true, noExpiry, maxDownloads: maxDownloads ?? null, label, createdBy: admin.name, expiresAt },
  })
  const origin = process.env.DEPLAY_APP_URL ?? getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin
  await audit(event, { action: 'app.link.create', targetType: 'app-link', targetId: link.id, targetName: release.versionName, details: { label, noExpiry, expiresAt: noExpiry ? null : expiresAt.toISOString(), maxDownloads: maxDownloads ?? null } })
  setResponseStatus(event, 201)
  return { id: link.id, url: `${origin}/dl/${token}`, expiresAt: noExpiry ? null : expiresAt.toISOString(), maxDownloads: maxDownloads ?? null, version: release.versionName }
})
