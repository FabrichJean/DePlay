import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'

// Fichier d'une annonce, pour un utilisateur connecté (annonce en cours) ou pour un administrateur (aperçu d'un brouillon).
// Envoyé avec le type lu dans le fichier, jamais interprété par le navigateur (nosniff), avec les plages d'octets pour les vidéos.
export default defineEventHandler(async (event) => {
  const { userId } = requireSessionUser(event)
  const id = getRouterParam(event, 'id') ?? ''
  const mediaId = getRouterParam(event, 'mediaId') ?? ''
  if (!/^[A-Za-z0-9]+$/.test(id) || !/^[A-Za-z0-9]+$/.test(mediaId)) throw createError({ statusCode: 400, statusMessage: 'Invalid identifier.' })

  const [announcement, media] = await Promise.all([
    prisma.announcement.findUnique({ where: { id } }),
    prisma.announcementMedia.findFirst({ where: { id: mediaId, announcementId: id } }),
  ])
  if (!announcement || !media) throw createError({ statusCode: 404, statusMessage: 'Not found.' })
  // Un utilisateur ne voit que les fichiers d'une annonce déjà publiée ; l'administrateur voit aussi les brouillons
  if (announcement.status === 'draft' && !(await isAdmin(event, userId))) throw createError({ statusCode: 404, statusMessage: 'Not found.' })

  const file = join(mediaFolder(id), media.file)
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) throw createError({ statusCode: 404, statusMessage: 'Not found.' })

  setResponseHeader(event, 'content-type', media.mime)
  setResponseHeader(event, 'x-content-type-options', 'nosniff')
  setResponseHeader(event, 'content-security-policy', "default-src 'none'; sandbox")
  setResponseHeader(event, 'cache-control', 'private, max-age=86400')
  setResponseHeader(event, 'accept-ranges', 'bytes')

  const range = /^bytes=(\d*)-(\d*)$/.exec(getHeader(event, 'range') ?? '')
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]))
    let end = range[1] && range[2] ? Number(range[2]) : info.size - 1
    end = Math.min(end, info.size - 1)
    if (start > end || start >= info.size) {
      setResponseStatus(event, 416)
      setResponseHeader(event, 'content-range', `bytes */${info.size}`)
      return ''
    }
    start = Math.max(0, start)
    setResponseStatus(event, 206)
    setResponseHeader(event, 'content-range', `bytes ${start}-${end}/${info.size}`)
    setResponseHeader(event, 'content-length', end - start + 1)
    return sendStream(event, createReadStream(file, { start, end }))
  }
  setResponseHeader(event, 'content-length', info.size)
  return sendStream(event, createReadStream(file))
})
