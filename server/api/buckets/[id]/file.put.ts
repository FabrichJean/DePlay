import { randomBytes } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

class TooLargeError extends Error {}

// Envoi d'un fichier : le corps de la requête est écrit en flux dans un fichier temporaire (jamais en mémoire),
// puis placé d'un coup (renommage atomique) une fois la taille et le quota vérifiés.
//   PUT /api/buckets/:id/file?path=/dossier/fichier.txt[&overwrite=1]
// Les dossiers manquants sont créés. Un fichier qui existe déjà donne une 409 (code « exists ») sauf avec overwrite=1.
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  await assertNotPaused('uploads')
  const project = await loadBucket(event, userId, getRouterParam(event, 'id'))
  const query = getQuery(event)
  const segments = parsePath(query.path, { allowEmpty: false })
  const overwrite = query.overwrite === '1'
  const max = limits.maxBucketFileBytes

  const declared = Number(getRequestHeader(event, 'content-length'))
  if (Number.isFinite(declared) && declared > max) {
    throw createError({ statusCode: 413, statusMessage: `This file is larger than ${formatMegabytes(max)}.`, data: { code: 'too-large' } })
  }

  // Refus rapide, avant de lire le corps, quand le nom est déjà pris
  const early = await entryStat(project.id, segments)
  if (early?.isDirectory()) throw createError({ statusCode: 409, statusMessage: 'A folder already has this name.', data: { code: 'is-folder' } })
  if (early && !overwrite) throw createError({ statusCode: 409, statusMessage: 'A file with this name already exists.', data: { code: 'exists' } })

  await mkdir(uploadsDir(), { recursive: true, mode: 0o750 })
  const temp = join(uploadsDir(), randomBytes(16).toString('hex'))
  let size = 0
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      size += chunk.length
      if (size > max) callback(new TooLargeError())
      else callback(null, chunk)
    },
  })

  try {
    await pipeline(event.node.req, counter, createWriteStream(temp, { flags: 'wx', mode: 0o640 }))
  } catch (error) {
    await rm(temp, { force: true })
    if (error instanceof TooLargeError) {
      throw createError({ statusCode: 413, statusMessage: `This file is larger than ${formatMegabytes(max)}.`, data: { code: 'too-large' } })
    }
    // Connexion coupée par le navigateur (annulation) ou corps incomplet
    throw createError({ statusCode: 400, statusMessage: 'The upload was interrupted.', data: { code: 'interrupted' } })
  }

  try {
    return await withBucketLock(project.id, async () => {
      const fresh = await prisma.project.findUnique({ where: { id: project.id } })
      if (!fresh) throw createError({ statusCode: 404, statusMessage: 'Bucket not found' })
      const existing = await entryStat(project.id, segments)
      if (existing?.isDirectory()) throw createError({ statusCode: 409, statusMessage: 'A folder already has this name.', data: { code: 'is-folder' } })
      if (existing && !overwrite) throw createError({ statusCode: 409, statusMessage: 'A file with this name already exists.', data: { code: 'exists' } })

      const bytesDelta = size - (existing?.size ?? 0)
      const filesDelta = existing ? 0 : 1
      await assertQuota(fresh, bytesDelta, filesDelta)
      await ensureFolders(project.id, segments.slice(0, -1))
      await rename(temp, absolutePath(project.id, segments))
      const usage = await adjustUsage(project.id, bytesDelta, filesDelta)
      setResponseStatus(event, existing ? 200 : 201)
      return { path: joinPath(segments), size, replaced: Boolean(existing), usage }
    })
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
})
