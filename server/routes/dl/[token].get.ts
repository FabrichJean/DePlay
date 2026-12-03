import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { hostOf, landingUrl } from '../../../utils/platform-urls.mjs'

// Nom du site public dans les messages d'erreur (l'APK s'y demande)
const WEBSITE = hostOf(landingUrl()) || 'the website'

// Téléchargement de l'APK : https://<plateforme>/dl/<jeton>. Le jeton vient de POST /api/app/link ; il est court, limité en nombre d'usages
// et lié au navigateur qui l'a demandé. Le fichier est lu sur le disque et servi avec reprise (Range) : Chrome reprend un téléchargement coupé.
const dead = (statusCode: number, statusMessage: string) => createError({ statusCode, statusMessage })

function parseRange(header: string | undefined, size: number): { start: number, end: number } | null | 'invalid' {
  if (!header) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match || (match[1] === '' && match[2] === '')) return 'invalid'
  let start: number
  let end: number
  if (match[1] === '') {
    const suffix = Number(match[2])
    start = Math.max(0, size - suffix)
    end = size - 1
  } else {
    start = Number(match[1])
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1)
  }
  return start > end || start >= size ? 'invalid' : { start, end }
}

export default defineEventHandler(async (event) => {
  const ip = clientIp(event)
  if (overLimit(`app-dl:${ip}`, 60, 60_000)) throw dead(429, 'Too many requests. Try again in a minute.')

  const token = getRouterParam(event, 'token') ?? ''
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) throw dead(404, 'This download link does not exist.')

  const link = await prisma.appLink.findUnique({ where: { tokenHash: sha256(token) } })
  if (!link) {
    // Quelqu'un qui essaie des jetons au hasard : quinze essais en dix minutes sont signalés
    securitySignal('app.dl-guess', ip, { threshold: 15, windowMs: 10 * 60_000, severity: 'medium', title: 'Someone is guessing app download links', detail: `Repeated requests for unknown app download links from ${ip}.`, data: { ip } })
    throw dead(404, 'This download link does not exist.')
  }

  const settings = await getAppSettings()
  if (!settings.enabled) throw dead(503, 'The app download is turned off for now.')
  if (link.revokedAt) throw dead(410, `This download link was withdrawn. Request a new one on ${WEBSITE}.`)
  if (!link.noExpiry && link.expiresAt < new Date()) throw dead(410, `This download link has expired. Request a new one on ${WEBSITE}.`)

  // Le lien d'un visiteur ne vaut que pour le navigateur qui l'a demandé ; un lien créé par un administrateur se partage
  if (!link.shared) {
    const session = visitorSession(event, false)
    if (!session || session.hash !== link.sessionId) {
      throw dead(403, `This link was created for another browser session. Open ${WEBSITE} in this browser and ask for your own link.`)
    }
  }

  const release = await prisma.appRelease.findUnique({ where: { id: link.releaseId } })
  // Un lien partagé vise une version précise, même retirée du site ; celui d'un visiteur ne vaut que pour la version publiée
  if (!release || (!link.shared && !release.published)) throw dead(410, `A newer version is available. Request a new link on ${WEBSITE}.`)
  const info = await stat(releasePath(release.file)).catch(() => null)
  if (!info?.isFile()) throw dead(404, 'This version is not available right now.')

  const size = info.size
  const range = parseRange(getHeader(event, 'range'), size)
  if (range === 'invalid') {
    setResponseHeader(event, 'content-range', `bytes */${size}`)
    throw dead(416, 'Invalid range.')
  }
  const head = event.method === 'HEAD'
  const resumes = range !== null && range.start > 0

  if (!head) {
    if (resumes && link.downloads === 0) throw dead(416, 'Invalid range.')
    // Un téléchargement compte une fois, à son début : une reprise (Range à partir du milieu) ne consomme pas le lien
    if (!resumes) {
      const now = new Date()
      const cap = link.shared ? link.maxDownloads : settings.maxDownloadsPerLink
      const claimed = await prisma.appLink.updateMany({
        where: { id: link.id, ...(cap === null ? {} : { downloads: { lt: cap } }) },
        data: { downloads: { increment: 1 }, lastDownloadAt: now, ...(link.firstDownloadAt ? {} : { firstDownloadAt: now }) },
      })
      if (!claimed.count) throw dead(410, `This download link was already used the maximum number of times. Request a new one on ${WEBSITE}.`)
    }
  }

  const start = range ? range.start : 0
  const end = range ? range.end : size - 1
  setResponseHeaders(event, {
    'content-type': 'application/vnd.android.package-archive',
    'content-disposition': `attachment; filename="${release.fileName}"`,
    'accept-ranges': 'bytes',
    'content-length': String(end - start + 1),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  })
  if (range) {
    setResponseStatus(event, 206)
    setResponseHeader(event, 'content-range', `bytes ${start}-${end}/${size}`)
  }
  if (head) return ''

  const stream = createReadStream(releasePath(release.file), { start, end })
  // Fichier envoyé jusqu'au dernier octet : téléchargement complet (et non un abandon en route)
  stream.on('end', () => {
    // Un lien partagé sert plusieurs fois : son état ne passe pas à « terminé »
    if (end === size - 1 && !link.shared) prisma.appLink.update({ where: { id: link.id }, data: { completedAt: new Date() } }).catch(() => {})
  })
  return sendStream(event, stream)
})
