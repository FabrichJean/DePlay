// Fiche d'un projet : configuration, déploiements, état du conteneur, dossier de travail, liens
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)

  const project = await prisma.project.findUnique({ where: { id } })
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })

  const [deployments, owner, shell, shares, history] = await Promise.all([
    prisma.deployment.findMany({
      where: { projectId: id },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, status: true, branch: true, commit: true, duration: true, createdAt: true, claimedAt: true, url: true },
    }),
    project.ownerId ? getUserSummary(event, project.ownerId).catch(() => null) : null,
    readSnapshot<ShellSnapshot>('shell'),
    prisma.bucketShare.count({ where: { projectId: id } }),
    prisma.auditLog.findMany({ where: { targetType: 'project', targetId: id }, orderBy: { id: 'desc' }, take: 25 }),
  ])

  // Variables d'environnement : seuls les noms sont montrés, jamais les valeurs
  let envKeys: string[] = []
  try { envKeys = (JSON.parse(project.envVars) as { key?: string }[]).map((item) => String(item.key ?? '')).filter(Boolean) } catch { envKeys = [] }

  let container: { name: string, state: string } | null = null
  if (project.type === 'webservice') {
    const name = serviceName(project.id)
    const result = await podman(['inspect', '-f', '{{.State.Status}}', name])
    container = { name, state: result.code === 0 ? result.stdout.trim() : result.code === -1 ? 'unavailable' : 'missing' }
  }

  const workspaceBytes = project.type !== 'website' && project.type !== 'bucket' ? await folderBytes(workspaceDir(project.id)) : null
  const session = shell.data?.sessions.find((item) => item.projectId === id) ?? null

  return {
    project: {
      id: project.id,
      name: project.name,
      description: project.description,
      type: project.type,
      status: project.status,
      url: project.url,
      source: project.source,
      repository: project.repository,
      branch: project.branch,
      preset: project.preset,
      runtime: project.runtime,
      port: project.port,
      rootDirectory: project.rootDirectory,
      installCommand: project.installCommand,
      buildCommand: project.buildCommand,
      outputDirectory: project.outputDirectory,
      startCommand: project.startCommand,
      sourceBytes: project.sourceBytes,
      outputBytes: project.outputBytes,
      fileCount: project.fileCount,
      suspendedAt: project.suspendedAt?.toISOString() ?? null,
      suspendedReason: project.suspendedReason,
      suspendedBy: project.suspendedBy,
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
    },
    ownerId: project.ownerId,
    owner,
    envKeys,
    container,
    workspaceBytes,
    shares,
    session,
    deployments: deployments.map((row) => ({
      id: row.id,
      status: row.status,
      branch: row.branch,
      commit: row.commit,
      duration: row.duration,
      url: row.url,
      queued: row.status === 'building' && !row.claimedAt,
      createdAt: row.createdAt.toISOString(),
    })),
    history: history.map(auditView),
  }
})
