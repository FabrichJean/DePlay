import type { FrameworkPreset, WebsiteProjectInput } from '../../../types/website'
import type { StoredFile } from '../../utils/project-storage'
import { envVariablesError, normalizeEnvVariables } from '../../../utils/env-variables'
import { isDockerRuntime, isRuntime, readDockerSettings } from '../../utils/runtimes'

const PRESETS: FrameworkPreset[] = ['nuxt', 'next', 'vite', 'static']
const NAME_PATTERN = /^[a-z0-9-]{3,40}$/

interface ParsedRequest {
  body: Partial<WebsiteProjectInput>
  files: StoredFile[]
  fileCount: number
  totalBytes: number
}

// Accepte du JSON (dépôt Git) ou du multipart (archive, ou fichiers déposés + champ « config »)
async function parseRequest(event: Parameters<typeof readBody>[0]): Promise<ParsedRequest> {
  const contentType = getHeader(event, 'content-type') ?? ''

  if (!contentType.includes('multipart/form-data')) {
    return { body: await readBody<Partial<WebsiteProjectInput>>(event), files: [], fileCount: 0, totalBytes: 0 }
  }

  const parts = (await readMultipartFormData(event)) ?? []
  const config = parts.find((part) => part.name === 'config')

  let body: Partial<WebsiteProjectInput> = {}
  try {
    body = config?.data ? JSON.parse(config.data.toString('utf8')) : {}
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid configuration payload' })
  }

  // Archive zip (envoi optimisé depuis le navigateur)
  const archive = parts.find((part) => part.name === 'archive' && part.data)
  if (archive) {
    return { body, ...extractArchive(archive.data) }
  }

  const uploads = parts.filter((part) => part.name === 'files' && part.filename)
  return {
    body,
    files: uploads.map((file) => ({ path: file.filename!, data: file.data })),
    fileCount: uploads.length,
    totalBytes: uploads.reduce((sum, file) => sum + file.data.length, 0),
  }
}

export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const lim = await limitsFor(userId)
  await assertNotPaused('builds')

  const { body, files, fileCount, totalBytes } = await parseRequest(event)
  const isUpload = body.source === 'upload'

  const errors: Partial<Record<keyof WebsiteProjectInput | 'files', string>> = {}
  if (!body.name || !NAME_PATTERN.test(body.name)) errors.name = 'Use 3–40 lowercase letters, digits or dashes.'
  else if (await isReservedName(body.name)) errors.name = 'This name is reserved. Choose another one.'
  if (!body.preset || !PRESETS.includes(body.preset)) errors.preset = 'Choose a framework preset.'
  const isService = body.type === 'webservice'
  // Docker : l'image est construite depuis le Dockerfile ; la commande de démarrage est facultative (CMD de l'image)
  const isDocker = isService && isDockerRuntime(body.runtime)
  const docker = readDockerSettings(body, isDocker, errors as Record<string, string>)
  if (isService) {
    if (!isRuntime(body.runtime ?? 'node')) errors.runtime = 'Choose a supported runtime.'
    if (!isDocker && !body.startCommand?.trim()) errors.startCommand = 'Enter the command that starts the service.'
    const services = await prisma.project.count({ where: { ownerId: userId, type: 'webservice' } })
    if (services >= lim.maxWebServicesPerUser) {
      const message = `This account already has ${services} web service${services > 1 ? 's' : ''} (limit ${lim.maxWebServicesPerUser}).`
      throw createError({ statusCode: 409, statusMessage: message, data: { errors: { type: message } } })
    }
  }
  const envVariables = normalizeEnvVariables(body.env)
  const envError = envVariablesError(envVariables)
  if (envError) errors.env = envError

  if (isUpload) {
    if (fileCount === 0) errors.files = 'Add at least one file or folder.'
    if (totalBytes > MAX_UPLOAD_BYTES) {
      throw createError({ statusCode: 413, statusMessage: 'Upload exceeds 200 MB', data: { errors: { files: 'Upload exceeds 200 MB.' } } })
    }
  } else {
    if (!body.repository) errors.repository = 'Choose a repository.'
    if (!body.branch?.trim()) errors.branch = 'Branch is required.'
  }

  if (Object.keys(errors).length) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid website project', data: { errors } })
  }

  // Quota par compte : les fichiers uploadés comptent dès l'envoi
  if (isUpload) {
    const used = await storageUsed(userId)
    if (used + totalBytes > lim.storageQuotaBytes) {
      const message = `Storage limit reached: ${formatMegabytes(used)} used of ${formatMegabytes(lim.storageQuotaBytes)}.`
      throw createError({ statusCode: 413, statusMessage: message, data: { errors: { files: message } } })
    }
  }

  try {
    const row = await prisma.project.create({
      data: {
        name: body.name!,
        source: isUpload ? 'upload' : 'git',
        repository: body.repository ?? '',
        branch: body.branch?.trim() || 'main',
        preset: body.preset!,
        rootDirectory: body.rootDirectory?.trim() || './',
        // Docker : les commandes sont celles du Dockerfile
        installCommand: isDocker ? '' : body.installCommand ?? '',
        buildCommand: isDocker ? '' : body.buildCommand ?? '',
        outputDirectory: body.outputDirectory?.trim() || '.',
        ownerId: userId,
        fileCount: isUpload ? fileCount : 0,
        sourceBytes: isUpload ? totalBytes : 0,
        envVars: sealProjectEnv(envVariables),
        type: isService ? 'webservice' : 'website',
        startCommand: isService ? (body.startCommand ?? '').trim() : '',
        runtime: isService && isRuntime(body.runtime) ? body.runtime : 'node',
        dockerfile: docker.dockerfile,
        containerPort: docker.containerPort,
        status: 'building',
      },
    })

    // Fichiers puis premier déploiement, après la ligne projet ; en cas d'échec, tout est annulé
    try {
      if (isUpload) await writeProjectFiles(row.name, files)

      await prisma.deployment.create({
        data: initialDeploymentData(row, {
          source: isUpload ? 'upload' : 'git',
          repository: row.repository,
          fileCount,
          cloneToken: isUpload ? null : await githubToken(event, userId),
        }),
      })
    } catch (error) {
      await prisma.deployment.deleteMany({ where: { projectId: row.id } })
      await prisma.project.delete({ where: { id: row.id } })
      await removeProjectFiles(row.name)
      throw error
    }

    activity(event, { action: 'project.create', targetType: 'project', targetId: row.id, targetName: row.name, details: { type: row.type, source: row.source, preset: row.preset, repository: row.repository, branch: row.branch, fileCount: isUpload ? fileCount : 0, envCount: envVariables.length } })
    setResponseStatus(event, 201)
    return { id: row.id, name: row.name, fileCount: isUpload ? fileCount : undefined }
  } catch (error) {
    // P2002 : contrainte d'unicité violée, le nom est déjà pris
    if ((error as { code?: string }).code === 'P2002') {
      throw createError({
        statusCode: 409,
        statusMessage: 'Project name already taken',
        data: { errors: { name: 'A project with this name already exists.' } },
      })
    }
    throw error
  }
})
