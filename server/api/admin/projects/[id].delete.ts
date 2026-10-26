// Supprime un projet et toutes ses données. Confirmation : le nom du projet.
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = idParam(event)
  const body = await adminBody(event)

  const project = await prisma.project.findUnique({ where: { id } })
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  requireConfirmation(body, project.name)

  // Une session de shell ouverte est fermée d'abord (l'administrateur a confirmé la suppression)
  if (project.type === 'shell' || project.type === 'website' || project.type === 'webservice') {
    await sendCommand('shell', 'kill-session', { projectId: id }, admin.userId)
  }
  await deleteProjectCompletely(project)
  await audit(event, { action: 'project.delete', targetType: 'project', targetId: id, targetName: project.name, details: { type: project.type, ownerId: project.ownerId } })
  setResponseStatus(event, 200)
  return { ok: true }
})
