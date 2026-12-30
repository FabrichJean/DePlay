import { createReadStream } from 'node:fs'

// Télécharge une sauvegarde (SQL compressé)
export default defineEventHandler(async (event) => {
  const project = await loadDatabaseProject(event, { write: false })
  const row = await loadDatabase(project.id)
  const backup = await findBackup(row.id, getRouterParam(event, 'name'))
  activity(event, { action: 'database.download', targetType: 'project', targetId: project.id, targetName: project.name, details: { backup: backup.name } })
  setHeaders(event, {
    'content-type': 'application/gzip',
    'content-length': backup.bytes,
    'content-disposition': `attachment; filename="${project.name}-${backup.name}"`,
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
  })
  return sendStream(event, createReadStream(backup.path))
})
