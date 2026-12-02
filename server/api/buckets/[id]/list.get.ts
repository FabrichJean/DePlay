// Contenu d'un dossier du bucket
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const project = await loadBucket(event, userId, getRouterParam(event, 'id'), { need: 'viewer' })
  const segments = parsePath(getQuery(event).path ?? '')

  const info = await entryStat(project.id, segments)
  if (!info) throw createError({ statusCode: 404, statusMessage: 'This folder does not exist.' })
  if (!info.isDirectory()) throw createError({ statusCode: 400, statusMessage: 'This is a file, not a folder.' })

  const { entries, truncated } = await listFolder(project.id, segments)
  setHeader(event, 'Cache-Control', 'no-store')
  return { path: joinPath(segments), entries, truncated }
})
