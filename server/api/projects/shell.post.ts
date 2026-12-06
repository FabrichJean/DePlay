import { mkdir, rm } from 'node:fs/promises'

const NAME_PATTERN = /^[a-z0-9-]{3,40}$/
const REPOSITORY_PATTERN = /^[\w.-]+\/[\w.-]+$/

interface ShellProjectInput {
  name?: string
  runtime?: string
  /** Dépôt GitHub à cloner au premier lancement ; vide pour un dossier de travail vide */
  repository?: string
  branch?: string
}

// Crée un projet de type shell : un dossier de travail permanent avec son terminal, sans build ni déploiement.
// Il sert à préparer du code, puis à le déployer (« Deploy a folder »).
export default defineEventHandler(async (event) => {
  const userId = requireSessionUser(event).userId
  const lim = await limitsFor(userId)

  const body = (await readBody<ShellProjectInput>(event).catch(() => null)) ?? {}
  const errors: Record<string, string> = {}
  const name = body.name?.trim() ?? ''
  if (!NAME_PATTERN.test(name)) errors.name = 'Use 3–40 lowercase letters, digits or dashes.'
  else if (await isReservedName(name)) errors.name = 'This name is reserved. Choose another one.'
  const runtime = body.runtime ?? 'node'
  if (!isShellRuntime(runtime)) errors.runtime = 'Choose a supported runtime.'
  const repository = body.repository?.trim() ?? ''
  if (repository && !REPOSITORY_PATTERN.test(repository)) errors.repository = 'Use the owner/name form of a GitHub repository.'
  const branch = body.branch?.trim() || 'main'
  if (repository && !/^[\w./-]{1,100}$/.test(branch)) errors.branch = 'Invalid branch name.'
  if (Object.keys(errors).length) {
    throw createError({ statusCode: 400, statusMessage: Object.values(errors)[0], data: { errors } })
  }

  const count = await prisma.project.count({ where: { ownerId: userId, type: 'shell' } })
  if (count >= lim.maxShellProjectsPerUser) {
    const message = `This account already has ${count} shell project${count > 1 ? 's' : ''} (limit ${lim.maxShellProjectsPerUser}).`
    throw createError({ statusCode: 409, statusMessage: message, data: { errors: { name: message } } })
  }

  const row = await prisma.project.create({
    data: {
      name,
      type: 'shell',
      // Un dépôt est cloné à la première ouverture ; sinon le dossier de travail est créé vide ci-dessous
      source: repository ? 'git' : 'upload',
      repository,
      branch: repository ? branch : 'main',
      preset: 'static',
      runtime,
      ownerId: userId,
      status: 'live',
    },
  }).catch((error) => {
    // P2002 : contrainte d'unicité violée, le nom est déjà pris
    if ((error as { code?: string }).code === 'P2002') {
      throw createError({
        statusCode: 409,
        statusMessage: 'Project name already taken',
        data: { errors: { name: 'A project with this name already exists.' } },
      })
    }
    throw error
  })

  if (!repository) {
    try {
      await mkdir(workspaceDir(row.id), { recursive: true })
    } catch (error) {
      await prisma.project.delete({ where: { id: row.id } })
      await rm(workspaceDir(row.id), { recursive: true, force: true })
      throw error
    }
  }

  activity(event, { action: 'project.create', targetType: 'project', targetId: row.id, targetName: row.name, details: { type: 'shell' } })
  setResponseStatus(event, 201)
  return { id: row.id, name: row.name }
})
