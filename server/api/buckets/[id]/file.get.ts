// Téléchargement ou aperçu d'un fichier du bucket (Range pris en charge : lecture de vidéos, reprise).
// ?download=1 : téléchargement ; sinon affichage dans le navigateur quand le type est sûr (image, PDF, audio, vidéo, texte).
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const project = await loadBucket(event, userId, getRouterParam(event, 'id'), { need: 'viewer' })
  const query = getQuery(event)
  const segments = parsePath(query.path, { allowEmpty: false })

  const info = await entryStat(project.id, segments)
  if (!info) throw createError({ statusCode: 404, statusMessage: 'This file does not exist.' })
  if (!info.isFile()) throw createError({ statusCode: 400, statusMessage: 'This is a folder: download it as a zip.' })

  return await serveBucketFile(event, absolutePath(project.id, segments), info, {
    name: segments[segments.length - 1],
    disposition: query.download === '1' ? 'attachment' : 'inline',
  })
})
