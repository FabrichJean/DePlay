import { cp, lstat, rm } from 'node:fs/promises'
import { extname } from 'node:path'

type Conflict = 'fail' | 'overwrite' | 'keep-both'

interface OpBody {
  op?: string
  path?: string
  paths?: string[]
  name?: string
  to?: string
  onConflict?: Conflict
}

interface Result {
  path: string
  ok: boolean
  error?: string
  code?: string
  newPath?: string
}

const MAX_ITEMS = 500

const isInside = (child: string[], parent: string[]) => child.length >= parent.length && parent.every((segment, index) => child[index] === segment)

// Fichier ou dossier choisis en même temps qu'un de leurs parents : inutile de les traiter deux fois
function withoutDescendants(paths: string[][]): string[][] {
  return paths.filter((path, index) => !paths.some((other, otherIndex) => otherIndex !== index && other.length < path.length && isInside(path, other)))
}

// « photo.png » -> « photo (1).png », « photo (2).png »…
async function freeName(bucketId: string, folder: string[], name: string): Promise<string[]> {
  const extension = extname(name)
  const stem = extension ? name.slice(0, -extension.length) : name
  for (let n = 1; n < 1000; n++) {
    const candidate = [...folder, `${stem} (${n})${extension}`]
    if (!(await entryStat(bucketId, candidate))) return candidate
  }
  throw createError({ statusCode: 409, statusMessage: 'Could not find a free name.' })
}

// Les liens publics suivent le fichier quand il est renommé ou déplacé, et disparaissent avec lui
async function followShares(projectId: string, from: string[], to: string[] | null) {
  const prefix = joinPath(from)
  const shares = await prisma.bucketShare.findMany({ where: { projectId } })
  for (const share of shares) {
    if (share.path !== prefix && !share.path.startsWith(`${prefix}/`)) continue
    if (to === null) await prisma.bucketShare.delete({ where: { id: share.id } })
    else await prisma.bucketShare.update({ where: { id: share.id }, data: { path: joinPath(to) + share.path.slice(prefix.length) } })
  }
}

// Opérations sur les fichiers : mkdir, rename, move, copy, delete. Traitées une à une ; chaque élément a son résultat.
//   { op: 'mkdir', path }  { op: 'rename', path, name }  { op: 'move'|'copy', paths, to, onConflict }  { op: 'delete', paths }
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  await assertNotPaused('uploads')
  const project = await loadBucket(event, userId, getRouterParam(event, 'id'))
  const body = (await readBody<OpBody>(event).catch(() => null)) ?? {}
  const onConflict: Conflict = body.onConflict === 'overwrite' || body.onConflict === 'keep-both' ? body.onConflict : 'fail'

  const listed = Array.isArray(body.paths) ? body.paths : []
  if (listed.length > MAX_ITEMS) throw createError({ statusCode: 400, statusMessage: `${MAX_ITEMS} items at most per action.` })

  return await withBucketLock(project.id, async () => {
    const results: Result[] = []
    const fail = (path: string, error: unknown): void => {
      const known = error as { statusMessage?: string, data?: { code?: string } }
      results.push({ path, ok: false, error: known.statusMessage ?? 'This action failed.', code: known.data?.code })
    }
    const current = async () => (await prisma.project.findUnique({ where: { id: project.id } })) ?? project

    if (body.op === 'mkdir') {
      const segments = parsePath(body.path, { allowEmpty: false })
      const existing = await entryStat(project.id, segments)
      if (existing && !existing.isDirectory()) throw createError({ statusCode: 409, statusMessage: 'A file already has this name.', data: { code: 'exists' } })
      await ensureFolders(project.id, segments)
      results.push({ path: joinPath(segments), ok: true })
    } else if (body.op === 'rename') {
      const from = parsePath(body.path, { allowEmpty: false })
      validateName(body.name ?? '')
      const to = [...from.slice(0, -1), (body.name as string).normalize('NFC')]
      if (!(await entryStat(project.id, from))) throw createError({ statusCode: 404, statusMessage: 'This item does not exist.' })
      if (joinPath(from) !== joinPath(to)) {
        if (await entryStat(project.id, to)) throw createError({ statusCode: 409, statusMessage: 'An item with this name already exists.', data: { code: 'exists' } })
        await moveEntry(project.id, from, to)
        await followShares(project.id, from, to)
      }
      results.push({ path: joinPath(from), ok: true, newPath: joinPath(to) })
    } else if (body.op === 'move' || body.op === 'copy') {
      const destination = parsePath(body.to ?? '')
      const destinationInfo = await entryStat(project.id, destination)
      if (!destinationInfo?.isDirectory()) throw createError({ statusCode: 404, statusMessage: 'The destination folder does not exist.' })
      const sources = withoutDescendants(listed.map((path) => parsePath(path, { allowEmpty: false })))
      if (sources.length === 0) throw createError({ statusCode: 400, statusMessage: 'Nothing selected.' })

      for (const from of sources) {
        const label = joinPath(from)
        try {
          const sourceInfo = await entryStat(project.id, from)
          if (!sourceInfo) throw createError({ statusCode: 404, statusMessage: 'This item no longer exists.' })
          const name = from[from.length - 1]
          let to = [...destination, name]
          if (body.op === 'move' && joinPath(to) === label) { results.push({ path: label, ok: true, newPath: label }); continue }
          if (sourceInfo.isDirectory() && isInside(destination, from)) throw createError({ statusCode: 400, statusMessage: 'A folder cannot be put inside itself.', data: { code: 'into-itself' } })

          const clash = await entryStat(project.id, to)
          let replacedBytes = 0
          let replacedFiles = 0
          if (clash) {
            if (onConflict === 'fail') throw createError({ statusCode: 409, statusMessage: 'An item with this name already exists there.', data: { code: 'exists' } })
            if (onConflict === 'keep-both') to = await freeName(project.id, destination, name)
            else {
              if (clash.isDirectory() || sourceInfo.isDirectory()) throw createError({ statusCode: 409, statusMessage: 'Folders cannot be replaced: use “keep both”.', data: { code: 'merge-unsupported' } })
              replacedBytes = clash.size
              replacedFiles = 1
            }
          }

          if (body.op === 'copy') {
            const size = await treeSize(absolutePath(project.id, from))
            await assertQuota(await current(), size.bytes - replacedBytes, size.files - replacedFiles)
            if (replacedFiles) await rm(absolutePath(project.id, to), { force: true })
            await cp(absolutePath(project.id, from), absolutePath(project.id, to), {
              recursive: true,
              errorOnExist: true,
              force: false,
              // Seuls les fichiers et dossiers sont copiés : jamais de lien symbolique
              filter: async (source) => {
                const info = await lstat(source).catch(() => null)
                return Boolean(info && (info.isFile() || info.isDirectory()))
              },
            })
            await adjustUsage(project.id, size.bytes - replacedBytes, size.files - replacedFiles)
          } else {
            if (replacedFiles) {
              await rm(absolutePath(project.id, to), { force: true })
              await adjustUsage(project.id, -replacedBytes, -replacedFiles)
              await followShares(project.id, to, null)
            }
            await moveEntry(project.id, from, to)
            await followShares(project.id, from, to)
          }
          results.push({ path: label, ok: true, newPath: joinPath(to) })
        } catch (error) {
          fail(label, error)
        }
      }
    } else if (body.op === 'delete') {
      const targets = withoutDescendants(listed.map((path) => parsePath(path, { allowEmpty: false })))
      if (targets.length === 0) throw createError({ statusCode: 400, statusMessage: 'Nothing selected.' })
      for (const target of targets) {
        const label = joinPath(target)
        try {
          const info = await entryStat(project.id, target)
          if (info) {
            const size = await treeSize(absolutePath(project.id, target))
            await rm(absolutePath(project.id, target), { recursive: true, force: true })
            await adjustUsage(project.id, -size.bytes, -size.files)
            await followShares(project.id, target, null)
          }
          results.push({ path: label, ok: true })
        } catch (error) {
          fail(label, error)
        }
      }
    } else {
      throw createError({ statusCode: 400, statusMessage: 'Unknown action.' })
    }

    const usage = await adjustUsage(project.id, 0, 0)
    return { results, usage }
  })
})
