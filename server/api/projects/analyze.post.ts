import { analyze } from '../../../utils/project-analysis.mjs'
import { githubSnapshot, GithubUnavailable } from '../../../utils/github-snapshot.mjs'
import { githubToken } from '../../utils/github-token'
import { siteDomain } from '../../../utils/platform-urls.mjs'

// Analyse un projet avant sa création : ce qu'il contient, ce qui ferait échouer le déploiement, les réglages à corriger.
// Ne crée rien. Pour un dépôt GitHub, le serveur lit le dépôt (avec le jeton de l'utilisateur) ; pour des fichiers déposés,
// le navigateur envoie la liste des fichiers et le contenu de ceux qui comptent (package.json…), jamais le code entier.
const MAX_PATHS = 5000
const MAX_TEXTS = 40
const MAX_TEXT_LENGTH = 300 * 1024
const BRANCH = /^[\w][\w./-]{0,99}$/
const REPOSITORY = /^[\w.-]+\/[\w.-]+$/
const NAME_PATTERN = /^[a-z0-9-]{3,40}$/

// Au plus 30 analyses par minute et par compte (chacune appelle plusieurs fois GitHub)
const recent = new Map<string, number[]>()
function throttle(userId: string) {
  const now = Date.now()
  const hits = (recent.get(userId) ?? []).filter((time) => now - time < 60_000)
  if (hits.length >= 30) throw createError({ statusCode: 429, statusMessage: 'Too many checks. Wait a moment and try again.' })
  recent.set(userId, [...hits, now])
}

const str = (value: unknown, max = 300) => (typeof value === 'string' ? value.slice(0, max) : '')

export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  throttle(userId)

  const body = await readBody<Record<string, any>>(event)
  const raw = (body?.config ?? {}) as Record<string, unknown>
  const source = raw.source === 'upload' ? 'upload' : 'git'
  const type = raw.type === 'webservice' ? 'webservice' : 'website'
  const envKeys = Array.isArray(raw.envKeys) ? raw.envKeys.map((key) => str(key, 100)).slice(0, 100) : []
  const config = {
    name: str(raw.name, 60),
    type,
    source,
    runtime: raw.runtime === 'python' || raw.runtime === 'docker' ? raw.runtime : 'node',
    repository: str(raw.repository, 120),
    branch: str(raw.branch, 100).trim(),
    preset: str(raw.preset, 20),
    rootDirectory: str(raw.rootDirectory, 200) || './',
    installCommand: str(raw.installCommand, 500),
    buildCommand: str(raw.buildCommand, 500),
    outputDirectory: str(raw.outputDirectory, 200),
    startCommand: str(raw.startCommand, 500),
    dockerfile: str(raw.dockerfile, 200),
    containerPort: str(raw.containerPort, 10),
    envKeys,
    emptyEnvKeys: Array.isArray(raw.emptyEnvKeys) ? raw.emptyEnvKeys.map((key) => str(key, 100)).slice(0, 100) : [],
  }

  // Instantané du projet
  let snapshot: Record<string, any>
  if (source === 'upload') {
    const upload = (body?.upload ?? {}) as { paths?: unknown, texts?: unknown, totalBytes?: unknown }
    const paths = Array.isArray(upload.paths) ? upload.paths.filter((path): path is string => typeof path === 'string').map((path) => path.slice(0, 300)) : []
    if (paths.length > MAX_PATHS) throw createError({ statusCode: 413, statusMessage: 'Too many files to check.' })
    const textsIn = upload.texts && typeof upload.texts === 'object' ? (upload.texts as Record<string, unknown>) : {}
    const texts: Record<string, string> = {}
    for (const [path, value] of Object.entries(textsIn).slice(0, MAX_TEXTS)) {
      if (typeof value === 'string' && paths.includes(path)) texts[path] = value.slice(0, MAX_TEXT_LENGTH)
    }
    snapshot = { source: 'upload', paths, texts, totalBytes: Math.max(0, Number(upload.totalBytes) || 0) }
  } else {
    if (!REPOSITORY.test(config.repository)) throw createError({ statusCode: 400, statusMessage: 'Choose a repository first.' })
    if (config.branch && !BRANCH.test(config.branch)) throw createError({ statusCode: 400, statusMessage: 'Invalid branch name.' })
    const token = await githubToken(event, userId).catch(() => null)
    try {
      snapshot = await githubSnapshot({ repository: config.repository, branch: config.branch, config, token })
    } catch (error) {
      if (error instanceof GithubUnavailable) throw createError({ statusCode: 502, statusMessage: 'GitHub is not answering right now, so the project could not be checked.' })
      throw error
    }
  }

  // Compte : nom libre, limites, file d'attente, pause
  const lim = await limitsFor(userId)
  const controls = await getControls()
  const nameOk = NAME_PATTERN.test(config.name)
  let nameTaken = false
  let nameReserved = false
  const suggestions: string[] = []
  if (nameOk) {
    nameReserved = await isReservedName(config.name)
    nameTaken = Boolean(await prisma.project.findUnique({ where: { name: config.name }, select: { id: true } }))
    if (nameTaken || nameReserved) {
      for (const candidate of [2, 3, 4, 5, 6].map((n) => `${config.name.slice(0, 36)}-${n}`)) {
        if (suggestions.length >= 2) break
        if (!(await isReservedName(candidate)) && !(await prisma.project.findUnique({ where: { name: candidate }, select: { id: true } }))) suggestions.push(candidate)
      }
    }
  }
  snapshot.account = {
    webServices: await prisma.project.count({ where: { ownerId: userId, type: 'webservice' } }),
    webServicesLimit: lim.maxWebServicesPerUser,
    nameTaken,
    nameReserved,
    suggestions,
    storageQuota: lim.storageQuotaBytes,
    storageUsed: await storageUsed(userId),
    buildsRunning: await prisma.project.count({ where: { ownerId: userId, status: 'building' } }),
    buildsPaused: controls.buildsPaused,
    pausedMessage: controls.message,
    siteDomain: siteDomain(),
  }
  if (!nameOk) snapshot.account.nameTaken = false

  // Un dépôt dont la branche n'est pas précisée : la branche par défaut du dépôt
  if (source === 'git' && !config.branch && snapshot.repo?.defaultBranch) config.branch = snapshot.repo.defaultBranch

  const analysis = analyze(snapshot as any, config)
  return { analysis, branch: config.branch, analyzedAt: new Date().toISOString() }
})
