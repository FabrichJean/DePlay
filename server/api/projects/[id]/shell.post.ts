import { createHash, randomBytes } from 'node:crypto'

const TICKET_TTL_MS = 60 * 1000

// Adresse WebSocket du serveur de shell, telle que le navigateur doit s'y connecter
function shellUrl(event: Parameters<typeof getRequestURL>[0]): string {
  const configured = useRuntimeConfig().shellPublicUrl
  if (configured) return configured
  if (import.meta.dev) return 'ws://localhost:3200'
  const url = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true })
  return `${url.protocol === 'https:' ? 'wss' : 'ws'}://${url.host}/shell-ws`
}

// Ouvre une session de shell : renvoie un billet à usage unique que le navigateur présente au serveur de shell.
// Réservé à la session Clerk (un jeton CLI n'ouvre jamais de shell) et au propriétaire du projet.
// Corps facultatif { gitPush: true } (projets Git) : le jeton GitHub de l'utilisateur est alors disponible dans le shell, pour cette session seulement.
export default defineEventHandler(async (event) => {
  const { userId } = requireSessionUser(event)

  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) {
    throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  }
  assertOwner(project, userId)

  const body = await readBody<{ gitPush?: boolean }>(event).catch(() => null)
  const wantsPush = project.source === 'git' && body?.gitPush === true

  // Projet Git : le jeton GitHub sert à cloner à la première ouverture, et à pousser si l'utilisateur l'a demandé
  let githubAccess: string | null = null
  if (project.source === 'git' && (wantsPush || !(await workspaceExists(project.id)))) {
    githubAccess = await githubToken(event, userId).catch(() => null)
  }
  const gitPush = wantsPush && githubAccess !== null

  // Projet uploadé : on retient les sources telles qu'elles sont copiées, pour repérer plus tard un changement (CLI, autre envoi)
  if (project.source === 'upload' && project.type !== 'shell' && !(await workspaceExists(project.id))) {
    const projectHash = await projectSourceHash(project).catch(() => null)
    await writeSyncMeta(project.id, { projectHash: projectHash ?? undefined, syncedAt: undefined })
  }

  const ticket = randomBytes(32).toString('hex')
  await prisma.shellTicket.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 60 * 60 * 1000) } } })
  await prisma.shellTicket.create({
    data: {
      tokenHash: createHash('sha256').update(ticket).digest('hex'),
      projectId: project.id,
      ownerId: userId,
      cloneToken: githubAccess,
      gitPush,
      expiresAt: new Date(Date.now() + TICKET_TTL_MS),
    },
  })

  setResponseStatus(event, 201)
  return {
    ticket,
    url: shellUrl(event),
    source: project.source,
    gitPush,
    gitWarning: wantsPush && !gitPush ? 'Your account is not connected to GitHub, so git push is not available in this session.' : null,
  }
})
