// Contenu d'un dossier d'un bucket : noms et tailles seulement. L'administration ne télécharge ni ne lit les fichiers des utilisateurs ; chaque consultation est journalisée.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const project = await prisma.project.findUnique({ where: { id } })
  if (!project || project.type !== 'bucket') throw createError({ statusCode: 404, statusMessage: 'Bucket not found' })

  const segments = parsePath(queryText(event, 'path', 1024))
  const info = await entryStat(id, segments)
  if (!info?.isDirectory()) throw createError({ statusCode: 404, statusMessage: 'This folder does not exist.' })
  const { entries, truncated } = await listFolder(id, segments)
  await audit(event, { action: 'bucket.browse', targetType: 'bucket', targetId: id, targetName: project.name, details: { path: joinPath(segments), entries: entries.length } })
  entries.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'folder' ? -1 : 1))
  return { path: joinPath(segments), entries: entries.map((entry) => ({ name: entry.name, type: entry.type, size: entry.size, mtime: entry.mtime })), truncated }
})
