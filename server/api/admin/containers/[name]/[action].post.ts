// Agit sur un conteneur de la plateforme : redémarrer, arrêter, tuer, supprimer.
// Un service dont le projet est en ligne est relancé par le worker (surveillance toutes les 30 s) ; un shell se ferme par le serveur de shell.
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const name = getRouterParam(event, 'name') ?? ''
  const action = oneOf(getRouterParam(event, 'action'), 'action', ['restart', 'stop', 'kill', 'remove'] as const)
  if (!isManagedContainer(name)) throw createError({ statusCode: 400, statusMessage: 'Not a Deplay container.' })

  const { containers } = await listContainers()
  const container = containers.find((item) => item.name === name)
  if (!container) throw createError({ statusCode: 404, statusMessage: 'This container does not exist.' })

  let note = ''
  if (container.kind === 'shell') {
    if (action === 'restart') throw createError({ statusCode: 400, statusMessage: 'A shell session cannot be restarted: close it, the user reopens it.' })
    const answer = await sendCommand('shell', 'kill-session', { projectId: container.projectId }, admin.userId)
    // Le serveur de shell ne connaît pas ce conteneur (reste d'un arrêt brutal) : on le supprime directement
    if (!answer.ok) {
      const removed = await podman(['rm', '-f', name], 30_000)
      if (removed.code !== 0) throw createError({ statusCode: 502, statusMessage: removed.stderr.trim().split('\n').pop() || 'Could not remove the container.' })
      note = 'removed directly (the shell server did not know this session)'
    } else {
      note = answer.result
    }
  } else {
    const args = action === 'restart' ? ['restart', '-t', '5', name] : action === 'stop' ? ['stop', '-t', '5', name] : action === 'kill' ? ['kill', name] : ['rm', '-f', name]
    const result = await podman(args, 40_000)
    if (result.code !== 0) throw createError({ statusCode: 502, statusMessage: result.stderr.trim().split('\n').pop() || `podman ${action} failed.` })
    if (container.kind === 'service' && action !== 'restart') note = 'The worker restarts it within 30 seconds if the project is live.'
  }

  await audit(event, { action: `container.${action}`, targetType: 'container', targetId: name, targetName: name, details: { kind: container.kind, note } })
  return { ok: true, note }
})
