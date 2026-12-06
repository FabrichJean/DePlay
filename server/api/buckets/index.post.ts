import { mkdir, rm } from 'node:fs/promises'

const NAME_PATTERN = /^[a-z0-9-]{3,40}$/

// Crée un bucket : un projet de type « bucket » et son dossier de fichiers
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const lim = await limitsFor(userId)

  const body = (await readBody<{ name?: string }>(event).catch(() => null)) ?? {}
  const name = body.name?.trim() ?? ''
  if (!NAME_PATTERN.test(name)) {
    throw createError({ statusCode: 400, statusMessage: 'Use 3–40 lowercase letters, digits or dashes.', data: { errors: { name: 'Use 3–40 lowercase letters, digits or dashes.' } } })
  }
  if (await isReservedName(name)) {
    throw createError({ statusCode: 400, statusMessage: 'This name is reserved. Choose another one.', data: { errors: { name: 'This name is reserved. Choose another one.' } } })
  }

  const count = await prisma.project.count({ where: { ownerId: userId, type: 'bucket' } })
  if (count >= lim.maxBucketsPerUser) {
    const message = `This account already has ${count} bucket${count > 1 ? 's' : ''} (limit ${lim.maxBucketsPerUser}).`
    throw createError({ statusCode: 409, statusMessage: message, data: { errors: { name: message } } })
  }

  const row = await prisma.project.create({
    data: { name, type: 'bucket', source: 'upload', preset: 'static', status: 'live', ownerId: userId },
  }).catch((error) => {
    // P2002 : contrainte d'unicité violée, le nom est déjà pris
    if ((error as { code?: string }).code === 'P2002') {
      throw createError({ statusCode: 409, statusMessage: 'Project name already taken', data: { errors: { name: 'A project with this name already exists.' } } })
    }
    throw error
  })

  try {
    await mkdir(bucketDir(row.id), { recursive: true, mode: 0o750 })
  } catch (error) {
    await prisma.project.delete({ where: { id: row.id } })
    await rm(bucketDir(row.id), { recursive: true, force: true })
    throw error
  }

  activity(event, { action: 'bucket.create', targetType: 'bucket', targetId: row.id, targetName: row.name })
  setResponseStatus(event, 201)
  return { id: row.id, name: row.name }
})
