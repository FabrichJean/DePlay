import { readdir } from 'node:fs/promises'

// Recherche par nom dans un dossier et ses sous-dossiers
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const project = await loadBucket(event, userId, getRouterParam(event, 'id'), { need: 'viewer' })
  const query = getQuery(event)
  const needle = String(query.q ?? '').trim().toLowerCase()
  if (needle.length < 1 || needle.length > 100) throw createError({ statusCode: 400, statusMessage: 'Type something to search for.' })
  const start = parsePath(query.path ?? '')

  const info = await entryStat(project.id, start)
  if (!info?.isDirectory()) throw createError({ statusCode: 404, statusMessage: 'This folder does not exist.' })

  const results: { path: string, name: string, type: 'file' | 'folder', size: number, mtime: number, preview: PreviewKind }[] = []
  let visited = 0
  let truncated = false

  async function walk(segments: string[]) {
    if (truncated) return
    const entries = await readdir(absolutePath(project.id, segments), { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (entry.isSymbolicLink() || (!entry.isFile() && !entry.isDirectory())) continue
      if (++visited > BUCKET_MAX_SEARCH_VISITED || results.length >= BUCKET_MAX_SEARCH_RESULTS) { truncated = true; return }
      const child = [...segments, entry.name]
      if (entry.name.toLowerCase().includes(needle)) {
        const stats = await entryStat(project.id, child)
        if (stats) {
          results.push({
            path: joinPath(child),
            name: entry.name,
            type: stats.isDirectory() ? 'folder' : 'file',
            size: stats.isDirectory() ? 0 : stats.size,
            mtime: Math.floor(stats.mtimeMs),
            preview: stats.isDirectory() ? null : previewKind(entry.name),
          })
        }
      }
      if (entry.isDirectory()) await walk(child)
      if (truncated) return
    }
  }

  await walk(start)
  setHeader(event, 'Cache-Control', 'no-store')
  return { results, truncated }
})
