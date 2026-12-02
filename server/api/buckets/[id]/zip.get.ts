import { createReadStream } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { Zip, ZipPassThrough } from 'fflate'

interface Item {
  zipName: string
  absolute: string | null
  mtime: number
}

// Archive zip de fichiers et dossiers du bucket, construite en flux (sans charger les fichiers en mémoire).
//   GET /api/buckets/:id/zip?path=/dossier&path=/fichier.txt
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const project = await loadBucket(event, userId, getRouterParam(event, 'id'), { need: 'viewer' })
  const raw = getQuery(event).path
  const requested = (Array.isArray(raw) ? raw : [raw]).filter((value): value is string => typeof value === 'string')
  if (requested.length === 0 || requested.length > BUCKET_MAX_ZIP_ITEMS) {
    throw createError({ statusCode: 400, statusMessage: `Choose between 1 and ${BUCKET_MAX_ZIP_ITEMS} items.` })
  }

  // Liste des entrées à archiver, établie avant d'envoyer le moindre octet : une erreur reste une vraie réponse d'erreur
  const items: Item[] = []
  let total = 0
  async function collect(segments: string[], zipPrefix: string) {
    const info = await entryStat(project.id, segments)
    if (!info) throw createError({ statusCode: 404, statusMessage: `“${segments[segments.length - 1] ?? 'item'}” does not exist.` })
    const name = zipPrefix + (segments[segments.length - 1] ?? project.name)
    if (info.isFile()) {
      items.push({ zipName: name, absolute: absolutePath(project.id, segments), mtime: info.mtimeMs })
      total++
    } else if (info.isDirectory()) {
      items.push({ zipName: `${name}/`, absolute: null, mtime: info.mtimeMs })
      for (const entry of await readdir(absolutePath(project.id, segments), { withFileTypes: true })) {
        if (entry.isSymbolicLink() || (!entry.isFile() && !entry.isDirectory())) continue
        if (total > limits.maxBucketFiles) throw createError({ statusCode: 413, statusMessage: 'Too many files for one archive.' })
        await collect([...segments, entry.name], `${name}/`.replace(/^\/+/, ''))
      }
    }
  }
  const roots = requested.map((value) => parsePath(value, { allowEmpty: true }))
  for (const segments of roots) await collect(segments, '')

  const archiveName = roots.length === 1 && roots[0].length > 0 ? `${roots[0][roots[0].length - 1]}.zip` : `${project.name}.zip`
  const ascii = archiveName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  setHeader(event, 'Content-Type', 'application/zip')
  setHeader(event, 'Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(archiveName)}`)
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  setHeader(event, 'Cache-Control', 'no-store')

  // Le flux de sortie ne grossit pas si le navigateur lit lentement : la lecture des fichiers attend qu'il consomme
  let wake: (() => void) | null = null
  const output = new Readable({
    read() {
      const resume = wake
      wake = null
      resume?.()
    },
  })
  const send = async (chunk: Uint8Array) => {
    if (output.destroyed) return
    if (!output.push(Buffer.from(chunk))) await new Promise<void>((resolveWait) => { wake = resolveWait })
  }

  const pending: Uint8Array[] = []
  let finished: () => void = () => {}
  const done = new Promise<void>((resolveDone) => { finished = resolveDone })
  const zip = new Zip((error, chunk, final) => {
    if (error) { output.destroy(error); finished(); return }
    pending.push(chunk)
    if (final) finished()
  })
  const flush = async () => { while (pending.length) await send(pending.shift() as Uint8Array) }

  void (async () => {
    try {
      for (const item of items) {
        if (output.destroyed) break
        const file = new ZipPassThrough(item.zipName)
        file.mtime = item.mtime
        zip.add(file)
        if (item.absolute) {
          for await (const chunk of createReadStream(item.absolute)) {
            if (output.destroyed) break
            file.push(chunk as Uint8Array, false)
            await flush()
          }
        }
        file.push(new Uint8Array(0), true)
        await flush()
      }
      zip.end()
      await done
      await flush()
      output.push(null)
    } catch (error) {
      output.destroy(error as Error)
    }
  })()

  return sendStream(event, output)
})
