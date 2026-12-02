import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

// État du dossier de travail du shell : existe-t-il, quelle taille, une session est-elle ouverte
export default defineEventHandler(async (event) => {
  const userId = requireSessionUser(event).userId

  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) {
    throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  }
  await assertAccess(project, userId, 'viewer')

  const exists = await workspaceExists(project.id)
  let bytes: number | null = null
  if (exists) {
    // du est bien plus rapide que de parcourir node_modules en JavaScript
    const result = await run('du', ['-sk', workspaceDir(project.id)], { timeout: 8000 }).catch(() => null)
    const kilobytes = result ? Number.parseInt(result.stdout, 10) : Number.NaN
    bytes = Number.isFinite(kilobytes) ? kilobytes * 1024 : null
  }

  // Projet uploadé : les sources ont-elles changé (CLI, autre envoi) ou le dossier a-t-il été modifié depuis la dernière synchronisation ?
  let projectChanged = false
  let modified = false
  if (exists && project.source === 'upload') {
    const meta = await readSyncMeta(project.id)
    if (meta.projectHash) projectChanged = meta.projectHash !== (await projectSourceHash(project).catch(() => null))
    modified = (await workspaceModified(project, meta.syncedAt)) === true
  }

  return {
    exists,
    bytes,
    inUse: await workspaceInUse(project.id),
    source: project.source,
    canApply: project.source === 'upload' && project.type !== 'shell',
    projectChanged,
    modified,
  }
})
