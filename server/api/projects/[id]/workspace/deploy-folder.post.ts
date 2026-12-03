import { envVariablesError, normalizeEnvVariables } from '../../../../../utils/env-variables'

const NAME_PATTERN = /^[a-z0-9-]{3,40}$/

interface DeployFolderInput {
  folder?: string
  name?: string
  runtime?: string
  startCommand?: string
  installCommand?: string
  buildCommand?: string
  dockerfile?: string
  containerPort?: string | number
  /** Reprend les variables d'environnement du projet du shell */
  copyEnv?: boolean
}

// « Déployer un dossier » : un dossier du dossier de travail (par exemple un serveur lancé dans le shell) devient un nouveau web service,
// envoyé comme un upload. Le projet du shell n'est pas modifié.
export default defineEventHandler(async (event) => {
  const userId = requireSessionUser(event).userId
  const lim = await limitsFor(userId)
  await assertNotPaused('builds')

  const id = getRouterParam(event, 'id')
  const source = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!source) {
    throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  }
  assertOwner(source, userId)
  assertActive(source)
  if (source.type === 'bucket') throw createError({ statusCode: 400, statusMessage: 'A bucket has no workspace.' })
  if (!(await workspaceExists(source.id))) {
    throw createError({ statusCode: 404, statusMessage: 'There is no workspace for this project yet. Open the shell first.' })
  }

  const body = (await readBody<DeployFolderInput>(event).catch(() => null)) ?? {}
  const errors: Record<string, string> = {}
  const name = body.name?.trim() ?? ''
  if (!NAME_PATTERN.test(name)) errors.name = 'Use 3–40 lowercase letters, digits or dashes.'
  else if (await isReservedName(name)) errors.name = 'This name is reserved. Choose another one.'
  const runtime = body.runtime ?? 'node'
  if (!isRuntime(runtime)) errors.runtime = 'Choose a supported runtime.'
  const isDocker = isDockerRuntime(runtime)
  const docker = readDockerSettings(body, isDocker, errors)
  const startCommand = body.startCommand?.trim() ?? ''
  if (!startCommand && !isDocker) errors.startCommand = 'Enter the command that starts the service.'
  const envVariables = body.copyEnv ? normalizeEnvVariables(readProjectEnv(source.envVars)) : []
  const envError = envVariablesError(envVariables)
  if (envError) errors.env = envError
  if (Object.keys(errors).length) {
    throw createError({ statusCode: 400, statusMessage: Object.values(errors)[0], data: { errors } })
  }

  const services = await prisma.project.count({ where: { ownerId: userId, type: 'webservice' } })
  if (services >= lim.maxWebServicesPerUser) {
    throw createError({ statusCode: 409, statusMessage: `This account already has ${services} web service${services > 1 ? 's' : ''} (limit ${lim.maxWebServicesPerUser}).` })
  }
  if (await prisma.project.findUnique({ where: { name } })) {
    throw createError({ statusCode: 409, statusMessage: 'A project with this name already exists.' })
  }

  const { files, totalBytes } = await withExclusiveWorkspace(source.id, async () => {
    const folder = await resolveWorkspaceFolder(workspaceDir(source.id), body.folder)
    const read = await readSourceFiles(folder, new Set())
    if (read.files.length === 0) throw createError({ statusCode: 400, statusMessage: 'This folder is empty.' })
    return read
  })

  const used = await storageUsed(userId)
  if (used + totalBytes > lim.storageQuotaBytes) {
    throw createError({ statusCode: 413, statusMessage: `Storage limit reached: ${formatMegabytes(used)} used of ${formatMegabytes(lim.storageQuotaBytes)}.` })
  }

  const row = await prisma.project.create({
    data: {
      name,
      source: 'upload',
      type: 'webservice',
      preset: 'static',
      runtime,
      startCommand,
      installCommand: isDocker ? '' : body.installCommand?.trim() ?? '',
      buildCommand: isDocker ? '' : body.buildCommand?.trim() ?? '',
      dockerfile: docker.dockerfile,
      containerPort: docker.containerPort,
      rootDirectory: './',
      outputDirectory: '.',
      ownerId: userId,
      fileCount: files.length,
      sourceBytes: totalBytes,
      envVars: sealProjectEnv(envVariables),
      status: 'building',
    },
  }).catch((error) => {
    // P2002 : le nom a été pris entre la vérification et la création
    if ((error as { code?: string }).code === 'P2002') throw createError({ statusCode: 409, statusMessage: 'A project with this name already exists.' })
    throw error
  })

  try {
    await writeProjectFiles(row.name, files)
    await prisma.deployment.create({
      data: initialDeploymentData(row, { source: 'upload', repository: '', fileCount: files.length }),
    })
  } catch (error) {
    await prisma.deployment.deleteMany({ where: { projectId: row.id } })
    await prisma.project.delete({ where: { id: row.id } })
    await removeProjectFiles(row.name)
    throw error
  }

  setResponseStatus(event, 201)
  return { id: row.id, name: row.name, fileCount: files.length }
})
