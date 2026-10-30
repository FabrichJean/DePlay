import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  const release = await publishedRelease()
  if (!release) throw createError({ statusCode: 404, statusMessage: 'No app version is available yet.' })

  const info = await stat(releasePath(release.file)).catch(() => null)
  if (!info?.isFile()) throw createError({ statusCode: 404, statusMessage: 'This app version is not available right now.' })

  setResponseHeaders(event, {
    'content-type': 'application/vnd.android.package-archive',
    'content-disposition': `attachment; filename="${release.fileName}"`,
    'content-length': String(info.size),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  })

  return sendStream(event, createReadStream(releasePath(release.file)))
})
