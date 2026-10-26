// Ferme la session de shell d'un projet (tous ses onglets, ses liens publics, son conteneur)
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const body = await adminBody(event)
  const projectId = text(body.projectId, 'projectId', { required: true, max: 64 })
  if (!/^[A-Za-z0-9_-]+$/.test(projectId)) throw createError({ statusCode: 400, statusMessage: 'Invalid project identifier.' })

  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { name: true } })
  const answer = await sendCommand('shell', 'kill-session', { projectId }, admin.userId)
  await audit(event, { action: 'shell.kill', targetType: 'project', targetId: projectId, targetName: project?.name ?? projectId, details: { ok: answer.ok, result: answer.result } })
  if (!answer.ok) throw createError({ statusCode: answer.timedOut ? 504 : 409, statusMessage: answer.result })
  return { ok: true, result: answer.result }
})
