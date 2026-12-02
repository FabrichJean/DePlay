// État d'un bucket : taille, nombre de fichiers, quota du compte et limites. Recompte le contenu réel de temps en temps.
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const lim = await limitsFor(userId)
  const project = await loadBucket(event, userId, getRouterParam(event, 'id'), { allowSuspended: true, need: 'viewer' })

  const real = await reconcileUsage(project)
  const others = await storageUsed(userId, project.id)

  return {
    id: project.id,
    name: project.name,
    bytes: real.bytes,
    files: real.files,
    accountUsedBytes: others + real.bytes,
    quotaBytes: lim.storageQuotaBytes,
    maxFileBytes: lim.maxBucketFileBytes,
    maxFiles: lim.maxBucketFiles,
  }
})
