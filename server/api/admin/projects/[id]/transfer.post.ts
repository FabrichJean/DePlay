// Change le propriétaire d'un projet (les limites du nouveau compte ne sont pas vérifiées : c'est une décision d'administration)
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const body = await adminBody(event)
  const target = text(body.ownerId, 'ownerId', { required: true, max: 64 })
  if (!/^[A-Za-z0-9_-]+$/.test(target)) throw createError({ statusCode: 400, statusMessage: 'Invalid account identifier.' })

  const project = await prisma.project.findUnique({ where: { id } })
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  requireConfirmation(body, project.name)
  if (project.ownerId === target) throw createError({ statusCode: 409, statusMessage: 'This account already owns the project.' })
  if (await workspaceInUse(id)) throw createError({ statusCode: 409, statusMessage: 'A shell is open on this project. Close it first.' })

  const user = await getUserSummary(event, target, true).catch(() => null)
  if (!user) throw createError({ statusCode: 404, statusMessage: 'This account does not exist in Clerk.' })

  await prisma.project.update({ where: { id }, data: { ownerId: target } })
  await prisma.bucketShare.updateMany({ where: { projectId: id }, data: { ownerId: target } })
  await audit(event, { action: 'project.transfer', targetType: 'project', targetId: id, targetName: project.name, details: { from: project.ownerId, to: target, toEmail: user.email } })
  return { ok: true }
})
