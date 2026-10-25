import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Lit les fichiers du dossier de travail (sans node_modules ni .git, sans suivre les liens symboliques)
async function collect(root: string, preset: string) {
  const { files: listed } = await listSources(root, skippedAtRoot(preset))
  const files: StoredFile[] = []
  let totalBytes = 0
  for (const file of listed) {
    totalBytes += file.size
    if (totalBytes > MAX_UPLOAD_BYTES) throw createError({ statusCode: 413, statusMessage: 'The workspace is larger than 200 MB without node_modules and .git' })
    files.push({ path: file.path, data: await readFile(join(root, file.path)) })
  }
  return { files, totalBytes }
}

// « Appliquer au projet » : les fichiers du dossier de travail remplacent les sources du projet, puis il est redéployé.
// Si les sources du projet ont changé depuis la dernière synchronisation (déploiement par la CLI, par exemple), elles seraient écrasées :
// la requête doit alors porter { overwrite: true }.
// Réservé aux projets uploadés : un projet Git se met à jour avec git push.
export default defineEventHandler(async (event) => {
  const userId = requireSessionUser(event).userId

  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) {
    throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  }
  assertOwner(project, userId)

  if (project.source !== 'upload') {
    throw createError({ statusCode: 400, statusMessage: 'This project is deployed from Git: commit and push your changes, then redeploy.' })
  }
  if (!(await workspaceExists(project.id))) {
    throw createError({ statusCode: 404, statusMessage: 'There is no workspace for this project yet. Open the shell first.' })
  }
  const body = await readBody<{ overwrite?: boolean }>(event).catch(() => null)

  const inProgress = await prisma.deployment.findFirst({ where: { projectId: project.id, status: 'building' } })
  if (inProgress) {
    throw createError({ statusCode: 409, statusMessage: 'A deployment is already in progress' })
  }

  const result = await withExclusiveWorkspace(project.id, async () => {
    const meta = await readSyncMeta(project.id)
    if (!body?.overwrite && meta.projectHash && meta.projectHash !== (await projectSourceHash(project))) {
      throw createError({
        statusCode: 409,
        statusMessage: 'The project changed since your workspace was last synced (for example a CLI deploy). Pull its files first, or apply again to overwrite them.',
      })
    }

    const { files, totalBytes } = await collect(workspaceDir(project.id), project.preset)
    if (files.length === 0) {
      throw createError({ statusCode: 400, statusMessage: 'The workspace is empty' })
    }

    // Quota : l'ancienne version de ce projet est remplacée, elle ne compte donc pas
    const used = (await storageUsed(userId, project.id)) + project.outputBytes
    if (used + totalBytes > limits.storageQuotaBytes) {
      const message = `Storage limit reached: ${formatMegabytes(used)} used of ${formatMegabytes(limits.storageQuotaBytes)}.`
      throw createError({ statusCode: 413, statusMessage: message })
    }

    await replaceProjectFiles(project.name, files)
    // Le dossier de travail et le projet sont de nouveau identiques
    await writeSyncMeta(project.id, { projectHash: (await projectSourceHash(project)) ?? undefined, syncedAt: Date.now() })
    return { files, totalBytes }
  })
  const { files, totalBytes } = result

  const updated = await prisma.project.update({
    where: { id: project.id },
    data: { fileCount: files.length, sourceBytes: totalBytes, status: 'building' },
  })
  const deployment = await prisma.deployment.create({
    data: initialDeploymentData(updated, { source: 'upload', repository: '', fileCount: files.length }),
  })

  setResponseStatus(event, 201)
  return { id: deployment.id, projectId: project.id, fileCount: files.length }
})
