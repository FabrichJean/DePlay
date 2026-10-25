import { lstat, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const MAX_FILES = 5000
// Toujours exclus : dépendances, historique git et fichiers de liaison de la CLI
const ALWAYS_SKIPPED = new Set(['node_modules', '.git', '.deplay'])
// Dossiers produits par le build de chaque framework, à la racine du projet seulement
const BUILD_OUTPUTS: Record<string, string[]> = {
  nuxt: ['.nuxt', '.output'],
  next: ['.next', 'out'],
  vite: ['dist'],
}

// Réunit les fichiers du dossier de travail, sans suivre les liens symboliques
async function collect(root: string, skippedAtRoot: Set<string>) {
  const files: StoredFile[] = []
  let totalBytes = 0

  async function walk(dir: string, relative: string) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (ALWAYS_SKIPPED.has(entry.name) || (relative === '' && skippedAtRoot.has(entry.name))) continue
      const path = join(dir, entry.name)
      const info = await lstat(path)
      if (info.isSymbolicLink()) continue
      if (info.isDirectory()) {
        await walk(path, relative ? `${relative}/${entry.name}` : entry.name)
      } else if (info.isFile()) {
        if (files.length >= MAX_FILES) throw createError({ statusCode: 413, statusMessage: `Too many files (more than ${MAX_FILES}) in the workspace` })
        totalBytes += info.size
        if (totalBytes > MAX_UPLOAD_BYTES) throw createError({ statusCode: 413, statusMessage: 'The workspace is larger than 200 MB without node_modules and .git' })
        files.push({ path: relative ? `${relative}/${entry.name}` : entry.name, data: await readFile(path) })
      }
    }
  }

  await walk(root, '')
  return { files, totalBytes }
}

// « Appliquer au projet » : les fichiers du dossier de travail remplacent les sources du projet, puis il est redéployé.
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
  if (await workspaceInUse(project.id)) {
    throw createError({ statusCode: 409, statusMessage: 'Close the shell before applying the workspace.' })
  }

  const inProgress = await prisma.deployment.findFirst({ where: { projectId: project.id, status: 'building' } })
  if (inProgress) {
    throw createError({ statusCode: 409, statusMessage: 'A deployment is already in progress' })
  }

  const { files, totalBytes } = await collect(workspaceDir(project.id), new Set(BUILD_OUTPUTS[project.preset] ?? []))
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
