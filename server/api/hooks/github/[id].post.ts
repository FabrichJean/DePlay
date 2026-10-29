// Point d'entrée du webhook GitHub d'un projet : un push sur la branche du projet lance un déploiement.
// Public (GitHub n'a pas de session), donc la signature du corps est la seule preuve acceptée. Un projet inconnu, sans déploiement
// automatique ou sans secret répond 404, comme si l'adresse n'existait pas.
const MAX_BODY = 1_000_000
const ZERO_SHA = /^0+$/

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const project = /^[a-z0-9]{10,40}$/i.test(id) ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project || !project.autoDeploy || !project.webhookSecret || project.source !== 'git' || (project.type !== 'website' && project.type !== 'webservice')) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  }

  const declared = Number(getHeader(event, 'content-length') ?? 0)
  if (declared > MAX_BODY) throw createError({ statusCode: 413, statusMessage: 'Payload too large' })
  const raw = await readRawBody(event, false)
  if (!raw || raw.length === 0) throw createError({ statusCode: 400, statusMessage: 'Empty body' })
  if (raw.length > MAX_BODY) throw createError({ statusCode: 413, statusMessage: 'Payload too large' })

  if (!verifyGithubSignature(openSecret(project.webhookSecret), raw, getHeader(event, 'x-hub-signature-256'))) {
    securitySignal('app.webhook-forgery', project.id, { threshold: 5, windowMs: 10 * 60_000, severity: 'medium', title: `Forged webhook calls on project “${project.name}”`, detail: `Requests with a wrong signature reached the deployment webhook of ${project.name} (from ${clientIp(event)}). Someone found the address and is guessing the secret, or GitHub has an old secret.`, data: { projectId: project.id, ip: clientIp(event) } })
    throw createError({ statusCode: 401, statusMessage: 'Invalid signature' })
  }
  if (!(getHeader(event, 'content-type') ?? '').includes('application/json')) {
    throw createError({ statusCode: 415, statusMessage: 'Set the webhook content type to application/json' })
  }

  const kind = String(getHeader(event, 'x-github-event') ?? '').slice(0, 40)
  const deliveryId = String(getHeader(event, 'x-github-delivery') ?? '').slice(0, 80)
  if (!/^[A-Za-z0-9-]{8,80}$/.test(deliveryId)) throw createError({ statusCode: 400, statusMessage: 'Missing delivery id' })

  // Garde-fou contre une boucle ou un abus : au plus 30 livraisons acceptées par projet et par 10 minutes
  const recent = await prisma.webhookDelivery.count({ where: { projectId: project.id, createdAt: { gte: new Date(Date.now() - 10 * 60_000) } } })
  if (recent >= 30) throw createError({ statusCode: 429, statusMessage: 'Too many deliveries' })

  let payload: Record<string, any> = {}
  try { payload = JSON.parse(raw.toString('utf8')) } catch { throw createError({ statusCode: 400, statusMessage: 'Invalid JSON' }) }

  const ref = plainLine(payload.ref, 200)
  const after = plainLine(payload.after, 40)
  const commit = /^[0-9a-f]{7,40}$/i.test(after) && !ZERO_SHA.test(after) ? after.slice(0, 7) : ''

  async function record(outcome: 'queued' | 'ignored' | 'refused', detail: string): Promise<boolean> {
    try {
      await prisma.webhookDelivery.create({ data: { deliveryId, projectId: project!.id, event: kind, ref, commit, outcome, detail: detail.slice(0, 200) } })
      return true
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') return false
      throw error
    }
  }
  const finish = async (outcome: 'queued' | 'ignored' | 'refused', detail: string, extra: Record<string, unknown> = {}) => {
    if (!(await record(outcome, detail))) return { ok: true, duplicate: true }
    return { ok: outcome !== 'refused', outcome, detail, ...extra }
  }

  // Un lien de livraison rejoué par GitHub porte le même identifiant : traité une seule fois
  if (await prisma.webhookDelivery.findUnique({ where: { deliveryId } })) return { ok: true, duplicate: true }

  if (kind === 'ping') return finish('ignored', 'Connected: GitHub can reach Deplay.')
  if (kind !== 'push') return finish('ignored', `The "${kind || 'unknown'}" event does not trigger a deployment.`)

  if (String(payload.repository?.full_name ?? '').toLowerCase() !== project.repository.toLowerCase()) {
    return finish('ignored', 'The push is for another repository than the one of this project.')
  }
  if (payload.deleted === true || ZERO_SHA.test(after)) return finish('ignored', 'A branch was deleted.')
  if (ref !== `refs/heads/${project.branch}`) return finish('ignored', `The push is not on the branch "${project.branch}".`)

  // État du projet et de la plateforme : rien ne se déploie pour un projet ou un compte suspendu, ni pendant une pause des déploiements
  if (project.status === 'suspended' && project.suspendedAt) return finish('refused', 'The project is suspended.')
  if (project.ownerId && suspensionOf(project.ownerId)) return finish('refused', 'The account is suspended.')
  if ((await getControls()).buildsPaused) {
    await record('refused', 'Deployments are paused on the platform.')
    throw createError({ statusCode: 503, statusMessage: 'Deployments are paused. Redeliver this event later.' })
  }

  // Un déploiement déjà en attente construira la dernière version de la branche : inutile d'en empiler un second
  const waiting = await prisma.deployment.findFirst({ where: { projectId: project.id, status: 'building', claimedAt: null } })
  if (waiting) return finish('ignored', 'A deployment is already waiting: it will build this commit too.')

  let cloneToken: string | null = null
  if (project.ownerId) cloneToken = await githubToken(event, project.ownerId).catch(() => null)

  const pusher = plainLine(payload.pusher?.name ?? payload.sender?.login, 60)
  const message = plainLine(payload.head_commit?.message?.split('\n')[0], 100)
  const deployment = await prisma.deployment.create({
    data: initialDeploymentData(project, {
      source: 'git',
      repository: project.repository,
      fileCount: 0,
      cloneToken,
      trigger: 'webhook',
      commit,
      notes: [`Started by a push${pusher ? ` from ${pusher}` : ''}${commit ? ` (commit ${commit}${message ? `: ${message}` : ''})` : ''}.`],
    }),
  })
  await prisma.project.updateMany({ where: { id: project.id, NOT: { status: 'suspended' } }, data: { status: 'building' } })
  await record('queued', `Deployment started${commit ? ` for commit ${commit}` : ''}.`)

  setResponseStatus(event, 202)
  return { ok: true, outcome: 'queued', deploymentId: deployment.id }
})
