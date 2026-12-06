import { createHash, randomBytes } from 'node:crypto'

const TICKET_TTL_MS = 60 * 1000
// Billets par compte et par minute : largement au-dessus d'un usage normal (onglets, reconnexions)
const MAX_TICKETS_PER_MINUTE = 20

// Adresse WebSocket du serveur de shell, telle que le navigateur doit s'y connecter
function shellUrl(event: Parameters<typeof getRequestURL>[0]): string {
  const configured = useRuntimeConfig().shellPublicUrl
  if (configured) return configured
  if (import.meta.dev) return 'ws://localhost:3200'
  const url = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true })
  return `${url.protocol === 'https:' ? 'wss' : 'ws'}://${url.host}/shell-ws`
}

// Ouvre une session de shell : renvoie un billet à usage unique que le navigateur présente au serveur de shell.
// Réservé au propriétaire du projet, depuis sa session Clerk ou un jeton CLI qui a l'accès au shell.
// Un jeton CLI n'obtient jamais le jeton GitHub ni les variables du projet dans le shell : ces accès sont réservés au navigateur.
// Corps facultatif { projectEnv: true } : charge les variables d'environnement du projet dans l'onglet (elles contiennent des secrets : désactivé par défaut).
// Corps facultatif { gitPush: true } (projets Git) : le jeton GitHub de l'utilisateur est alors disponible dans le shell, pour cette session seulement.
export default defineEventHandler(async (event) => {
  const { userId, viaToken } = requireShellUser(event)
  await assertNotPaused('shells')
  await assertCanUseShell(userId)

  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) {
    throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  }
  const role = await assertAccess(project, userId, 'developer')
  assertActive(project)
  if (project.type === 'bucket') {
    throw createError({ statusCode: 400, statusMessage: 'A bucket has no shell. Manage its files from the Buckets page.' })
  }

  const recent = await prisma.shellTicket.count({ where: { ownerId: userId, createdAt: { gt: new Date(Date.now() - 60 * 1000) } } })
  if (recent >= MAX_TICKETS_PER_MINUTE) {
    throw createError({ statusCode: 429, statusMessage: 'Too many shell connections. Wait a moment and try again.' })
  }

  const body = await readBody<{ gitPush?: boolean, projectEnv?: boolean }>(event).catch(() => null)
  const wantsPush = project.source === 'git' && body?.gitPush === true && !viaToken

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
  // Un billet jamais utilisé ne doit pas garder un jeton GitHub en base : effacé dès l'expiration
  await prisma.shellTicket.updateMany({ where: { cloneToken: { not: null }, expiresAt: { lt: new Date() } }, data: { cloneToken: null } })
  await prisma.shellTicket.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 60 * 60 * 1000) } } })
  await prisma.shellTicket.create({
    data: {
      tokenHash: createHash('sha256').update(ticket).digest('hex'),
      projectId: project.id,
      ownerId: userId,
      cloneToken: githubAccess,
      gitPush,
      projectEnv: body?.projectEnv === true && project.type !== 'shell' && !viaToken && role === 'owner',
      viaToken,
      expiresAt: new Date(Date.now() + TICKET_TTL_MS),
    },
  })

  activity(event, { action: 'shell.open', targetType: 'project', targetId: project.id, targetName: project.name, details: { role, viaToken, gitPush, projectEnv: body?.projectEnv === true && !viaToken } })
  setResponseStatus(event, 201)
  return {
    ticket,
    url: shellUrl(event),
    source: project.source,
    gitPush,
    gitWarning: wantsPush && !gitPush ? 'Your account is not connected to GitHub, so git push is not available in this session.' : null,
  }
})
