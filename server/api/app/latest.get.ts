import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  const release = await publishedRelease()
  if (!release) throw createError({ statusCode: 404, statusMessage: 'No app version is available yet.' })

  const info = await stat(releasePath(release.file)).catch(() => null)
  if (!info?.isFile()) throw createError({ statusCode: 404, statusMessage: 'This app version is not available right now.' })

  // Reprise d'un téléchargement interrompu (« Range: bytes=N- ») : l'application reprend là où la coupure a eu lieu
  let start = 0
  const range = /^bytes=(\d+)-(\d*)$/.exec(getRequestHeader(event, 'range') ?? '')
  if (range) {
    start = Number(range[1])
    if (start >= info.size) {
      setResponseStatus(event, 416)
      setResponseHeader(event, 'content-range', `bytes */${info.size}`)
      return ''
    }
  }
  if (start > 0) {
    setResponseStatus(event, 206)
    setResponseHeader(event, 'content-range', `bytes ${start}-${info.size - 1}/${info.size}`)
  }

  setResponseHeaders(event, {
    'content-type': 'application/vnd.android.package-archive',
    'content-disposition': `attachment; filename="${release.fileName}"`,
    'content-length': String(info.size - start),
    'accept-ranges': 'bytes',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  })

  return sendStream(event, createReadStream(releasePath(release.file), { start }))
})
