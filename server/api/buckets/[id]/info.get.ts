// État d'un bucket : taille, nombre de fichiers, quota du compte et limites. Recompte le contenu réel de temps en temps.
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const project = await loadBucket(event, userId, getRouterParam(event, 'id'))

  const real = await reconcileUsage(project)
  const others = await storageUsed(userId, project.id)

  return {
    id: project.id,
    name: project.name,
    bytes: real.bytes,
    files: real.files,
    accountUsedBytes: others + real.bytes,
    quotaBytes: limits.storageQuotaBytes,
    maxFileBytes: limits.maxBucketFileBytes,
    maxFiles: limits.maxBucketFiles,
  }
})
