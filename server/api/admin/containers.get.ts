// Conteneurs en cours ou arrêtés, rattachés à leur projet et à leur propriétaire
export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const [{ containers, available }, shell, worker] = await Promise.all([listContainers(), readSnapshot<ShellSnapshot>('shell'), readSnapshot<WorkerSnapshot>('worker')])
  const ids = containers.map((container) => container.projectId).filter((id): id is string => Boolean(id))
  const projects = await prisma.project.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, ownerId: true, status: true } })
  const owners = await getUserSummaries(event, projects.map((project) => project.ownerId).filter((id): id is string => Boolean(id)))

  return {
    available,
    shellAlive: shell.alive,
    items: containers.map((container) => {
      const project = container.projectId ? projects.find((item) => item.id === container.projectId) : null
      const owner = project?.ownerId ? owners.get(project.ownerId) : null
      // Sans projet, ou sans session de shell connue, le conteneur est un reste
      const orphan = container.kind === 'service' ? !project : container.kind === 'shell' && shell.alive ? !shell.data?.sessions.some((session) => session.projectId === container.projectId) : false
      return {
        ...container,
        project: project ? { id: project.id, name: project.name, status: project.status } : null,
        owner: owner ? { id: owner.id, name: owner.name, email: owner.email } : null,
        orphan,
      }
    }),
    activeBuilds: worker.data?.activeBuilds ?? [],
  }
})
