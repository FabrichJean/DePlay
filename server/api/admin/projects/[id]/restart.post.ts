// Redémarre le conteneur d'un web service (sans rebuild)
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)

  const project = await prisma.project.findUnique({ where: { id } })
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  if (project.type !== 'webservice') throw createError({ statusCode: 400, statusMessage: 'Only web services have a container to restart.' })
  if (project.status === 'suspended') throw createError({ statusCode: 409, statusMessage: 'The project is suspended.' })

  const result = await podman(['restart', '-t', '5', serviceName(id)], 30_000)
  const ok = result.code === 0
  await audit(event, { action: 'project.restart', targetType: 'project', targetId: id, targetName: project.name, details: { ok, error: ok ? undefined : result.stderr.trim().slice(0, 200) } })
  if (!ok) throw createError({ statusCode: 502, statusMessage: `Could not restart the container: ${result.stderr.trim().split('\n').pop() || 'unknown error'}` })
  return { ok: true }
})
