// Worker de build.
// Lit les déploiements en attente dans la base, prépare le code, lance install/build dans un conteneur jetable,
// puis copie le dossier statique publié dans DEPLOY_SITES_DIR (servi par le bloc nginx *.<SITE_DOMAIN>).
// Plusieurs builds tournent en parallèle, dans les limites de config/limits.json.
// Lancer avec : npm run worker
//
// Isolation : avec BUILD_ISOLATION=docker (défaut), clone/install/build tournent dans un conteneur jetable.
// Avec BUILD_ISOLATION=none, les commandes s'exécutent directement sur cette machine : code de confiance uniquement.
import { PrismaClient } from '@prisma/client'
import { openSecret, readEnvVars } from './secrets.mjs'
import { nextRun } from './cron.mjs'
import { notify } from './notify.mjs'
import { scanDirectory, toSecurityEvents } from './content-scan.mjs'
import { alertEvent, loadIgnoreRules, recordEvent } from './security-events.mjs'
import { createDomainManager } from './domains.mjs'
import { containerEnv } from './container-env.mjs'
import { createDatabaseManager } from './databases.mjs'
import { startupOutput } from './startup-output.mjs'
import { request as httpRequest } from 'node:http'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { createServer as createNetServer, connect } from 'node:net'
import { chown, cp, mkdir, mkdtemp, readdir, realpath, rename, rm, stat } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'
import { appUrl, siteDomain } from '../utils/platform-urls.mjs'
import { DATA_MOUNT, describeDockerfile, normalizeDockerfilePath, parseHumanSize, resolveContainerPort } from '../utils/docker-service.mjs'

const STORAGE_DIR = process.env.NUXT_PROJECTS_STORAGE_DIR
if (!STORAGE_DIR) {
  console.error('NUXT_PROJECTS_STORAGE_DIR is required (set it in .env)')
  process.exit(1)
}

const BUILDS_DIR = resolve(process.env.DEPLOY_WORK_DIR ?? './storage/builds')
// Optionnel : construire un seul déploiement puis s'arrêter (tests). Rien d'autre ne tourne : ni reprise des sites et services,
// ni nettoyage, ni surveillance — ces tâches supprimeraient les conteneurs qu'elles ne trouvent pas dans une base de test.
const ONLY_DEPLOYMENT = process.env.WORKER_ONLY_DEPLOYMENT_ID
const COMMAND_TIMEOUT_MS = 10 * 60 * 1000
const POLL_MS = 3000

// Limites partagées avec l'application (config/limits.json)
const LIMITS = JSON.parse(readFileSync(new URL('../config/limits.json', import.meta.url), 'utf8'))
const MAX_CONCURRENT_BUILDS = Number(process.env.MAX_CONCURRENT_BUILDS ?? LIMITS.maxConcurrentBuilds)
const MAX_BUILDS_PER_USER = Number(process.env.MAX_BUILDS_PER_USER ?? LIMITS.maxBuildsPerUser)
const STORAGE_QUOTA_BYTES = LIMITS.storageQuotaBytes
// Administrateurs (DEPLAY_ADMIN_IDS de .env, même variable que l'application) : illimités sur leurs propres projets
// (stockage, nombre de builds en même temps, mémoire/CPU de leurs conteneurs). Le worker ne peut pas interroger
// Clerk pour résoudre un administrateur désigné seulement par e-mail ; seul l'identifiant compte ici.
const ADMIN_IDS = new Set((process.env.DEPLAY_ADMIN_IDS ?? '').split(',').map((value) => value.trim()).filter(Boolean))
const isAdminOwner = (ownerId) => Boolean(ownerId) && ADMIN_IDS.has(ownerId)
// Versions conservées pour le retour arrière : sites (copie du dossier publié, légère) et services (dossier du build, avec ses dépendances)
const RELEASES_DIR = resolve(process.env.DEPLOY_RELEASES_DIR ?? join(dirname(BUILDS_DIR), 'releases'))
const RELEASES_KEPT = Number(LIMITS.releasesKept ?? 3)
const SERVICE_RELEASES_KEPT = Number(LIMITS.serviceReleasesKept ?? 1)

// Isolation des commandes du projet (clone, install, build)
const ISOLATION = process.env.BUILD_ISOLATION ?? 'docker'
const BUILD_IMAGE = process.env.BUILD_IMAGE ?? 'docker.io/library/node:22-slim'
// Runtimes autorisés pour les web services (même liste que l'API) : seule une image de cette liste est utilisée
const RUNTIMES = JSON.parse(readFileSync(new URL('../config/runtimes.json', import.meta.url), 'utf8'))
const imageOf = (project) => RUNTIMES[project?.runtime]?.image ?? BUILD_IMAGE
// Variables propres au runtime (ex. PYTHONUSERBASE : les paquets Python restent dans le dossier du projet)
const runtimeEnvOf = (project) => RUNTIMES[project?.runtime]?.env ?? {}
const CLONE_IMAGE = process.env.CLONE_IMAGE ?? 'docker.io/alpine/git'
// Ressources par build : 1 CPU et 1 Go, pour qu'on puisse en lancer plusieurs
const BUILD_MEMORY = process.env.BUILD_MEMORY ?? '1g'
const BUILD_CPUS = process.env.BUILD_CPUS ?? '1'
// L'installation des dépendances est gourmande en CPU : elle a plus de cœurs que le build
const INSTALL_CPUS = process.env.INSTALL_CPUS ?? '2'
// Cache npm par compte (jamais partagé entre comptes)
const BUILD_CACHE_DIR = resolve(process.env.BUILD_CACHE_DIR ?? './storage/cache')
const BUILD_PIDS = process.env.BUILD_PIDS ?? '512'
// Web services : un conteneur par service, sur un port de cette plage (127.0.0.1 uniquement)
const WEB_MEMORY = LIMITS.webServiceMemory
const WEB_CPUS = LIMITS.webServiceCpus
// Préfixe des conteneurs et images du worker. À changer seulement pour faire tourner un worker de test à côté d'une instance :
// chaque worker supprime les conteneurs de services qu'il ne connaît pas (voir cleanupOrphanServices).
const CONTAINER_PREFIX = /^[a-z][a-z0-9-]{0,20}-$/.test(process.env.DEPLAY_CONTAINER_PREFIX ?? '') ? process.env.DEPLAY_CONTAINER_PREFIX : 'deplay-'
const SERVICE_PREFIX = `${CONTAINER_PREFIX}svc-`
const SERVICE_PORTS = { min: 8100, max: 9999 }
// Routage public : script root appelé via sudo (voir deploy/service-route.sh et deploy/sudoers.example)
const SERVICE_ROUTE_SCRIPT = process.env.SERVICE_ROUTE_SCRIPT ?? '/opt/deplay/deploy/service-route.sh'
// Liste des routes créées par le worker (le dossier nginx n'est pas lisible par ce compte)
const ROUTES_FILE = resolve(process.env.SERVICE_ROUTES_FILE ?? './storage/service-routes.json')

// Domaines personnalisés : script root appelé via sudo (voir deploy/domain-route.sh et deploy/setup-domains.sh)
const DOMAIN_ROUTE_SCRIPT = process.env.DOMAIN_ROUTE_SCRIPT ?? '/opt/deplay/deploy/domain-route.sh'
process.env.DOMAIN_ROUTES_FILE = resolve(process.env.DOMAIN_ROUTES_FILE ?? join(dirname(ROUTES_FILE), 'domain-routes.json'))

// Sites statiques : dossier servi par nginx (un seul bloc *.<SITE_DOMAIN>, voir deploy/nginx/deplay-sites.conf)
const SITE_DOMAIN = siteDomain()
const SITES_DIR = resolve(process.env.DEPLOY_SITES_DIR ?? '/www/wwwroot/deplay-sites')

// Captures d'écran des sites (une image par projet), lues par l'application
const THUMBNAILS_DIR = resolve(process.env.THUMBNAILS_DIR ?? './storage/thumbnails')
const THUMBNAIL_IMAGE = process.env.THUMBNAIL_IMAGE ?? 'mcr.microsoft.com/playwright:v1.49.0-jammy'

// Web services Docker : image construite depuis le Dockerfile du projet, une par version (retour arrière sans rebuild)
const DOCKER_IMAGE_PREFIX = `localhost/${CONTAINER_PREFIX}img-`
const DOCKER_BUILD_MEMORY = process.env.DOCKER_BUILD_MEMORY ?? '2g'
const DOCKER_BUILD_CPUS = Number(process.env.DOCKER_BUILD_CPUS ?? 2)
const DOCKER_BUILD_TIMEOUT_MS = Number(process.env.DOCKER_BUILD_TIMEOUT_MS ?? 20 * 60 * 1000)
const DOCKER_IMAGE_MAX_BYTES = Number(LIMITS.dockerImageMaxBytes ?? 3 * 1024 ** 3)
// Fichiers écrits par le conteneur hors de /data (couche modifiable) : au-delà, le service est arrêté pour protéger le disque
const DOCKER_WRITABLE_MAX_BYTES = Number(LIMITS.dockerWritableMaxBytes ?? 1024 ** 3)
// Le conteneur démarre parfois lentement (JVM, migrations) : délai d'attente du port plus long que pour Node ou Python
const DOCKER_START_TIMEOUT_MS = Number(process.env.DOCKER_START_TIMEOUT_MS ?? 90_000)
// Capacités laissées au conteneur, dans son propre espace utilisateur (rootless) : de quoi changer d'utilisateur au démarrage
// (images nginx, postgres…) et écouter sur un port bas ; rien qui touche l'hôte
const DOCKER_CAPS = ['CHOWN', 'SETUID', 'SETGID', 'DAC_OVERRIDE', 'FOWNER', 'NET_BIND_SERVICE', 'KILL']
// Dossier persistant de chaque service Docker (monté sur /data)
const SERVICE_DATA_DIR = resolve(process.env.SERVICE_DATA_DIR ?? join(dirname(BUILDS_DIR), 'service-data'))
// Correspondance d'utilisateurs (Podman rootless) : root dans le conteneur et dans les étapes RUN est un sous-UID de l'hôte, jamais le
// compte du worker. « 0:1:65536 » : UID 0 du conteneur -> UID 1 de l'espace rootless (premier sous-UID). Vide : désactivé (Docker).
const DOCKER_UIDMAP = process.env.DOCKER_UIDMAP

const SANDBOX_UID = process.getuid && process.getuid() !== 0 ? process.getuid() : 10001
const SANDBOX_GID = process.getgid && process.getgid() !== 0 ? process.getgid() : 10001

const prisma = new PrismaClient()

const domains = createDomainManager({
  prisma,
  scriptPath: DOMAIN_ROUTE_SCRIPT,
  siteDomain: SITE_DOMAIN,
  appUrl: appUrl(),
  acmeEmail: process.env.DEPLAY_ACME_EMAIL ?? '',
  noSudo: process.env.DOMAIN_ROUTE_NO_SUDO === '1',
  dnsServers: (process.env.DEPLAY_DNS_SERVERS ?? '').split(',').map((item) => item.trim()).filter(Boolean),
  serverIps: (process.env.DEPLAY_SERVER_IPS ?? '').split(',').map((item) => item.trim()).filter(Boolean),
  log: (message) => console.log(`[${new Date().toLocaleTimeString('en-GB', { hour12: false })}] ${message}`),
})

// Bases MySQL des web services (worker/databases.mjs). Un service à relancer est noté ici : la boucle principale s'en charge.
const servicesToRestart = new Set()
const databases = createDatabaseManager({
  prisma,
  docker,
  engine,
  uidMap,
  commandEnv: buildEnv,
  prefix: CONTAINER_PREFIX,
  image: process.env.MYSQL_IMAGE ?? 'docker.io/library/mysql:8.4',
  memory: LIMITS.databaseMemory,
  cpus: LIMITS.databaseCpus,
  maxBytes: LIMITS.maxDatabaseBytes,
  backupsDir: resolve(process.env.DATABASE_BACKUPS_DIR ?? './storage/database-backups'),
  stopService: (projectId) => docker(['rm', '-f', serviceName(projectId)]),
  restartService: (projectId) => servicesToRestart.add(projectId),
  log: (message) => console.log(`[${new Date().toLocaleTimeString('en-GB', { hour12: false })}] ${message}`),
})

// Un projet suspendu par l'administration ne change plus d'état à cause d'un build qui se termine
const markProject = (id, data) => prisma.project.updateMany({ where: { id, NOT: { status: 'suspended' } }, data })

// Quota de stockage du compte : celui de config/limits.json, sauf si l'administration l'a changé pour ce compte,
// ou si c'est un administrateur (toujours illimité, quoi que dise la table Account)
async function quotaFor(ownerId) {
  if (isAdminOwner(ownerId)) return Infinity
  if (!ownerId) return LIMITS.storageQuotaBytes
  const account = await prisma.account.findUnique({ where: { userId: ownerId }, select: { storageQuotaMb: true } })
  return account?.storageQuotaMb != null ? account.storageQuotaMb * 1024 * 1024 : LIMITS.storageQuotaBytes
}

// Sites publiés : arrêt (rien pour un site statique) et nettoyage du dossier servi
const running = new Map()

// Administration : horodatage de démarrage, builds à annuler, processus de chaque build (pour pouvoir les arrêter)
const startedAt = new Date().toISOString()
const cancelled = new Set()
const runsByDeployment = new Map()
const buildMeta = new Map()

const clock = () => new Date().toLocaleTimeString('en-GB', { hour12: false })
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

function formatDuration(ms) {
  const totalSeconds = Math.round(ms / 1000)
  return `${Math.floor(totalSeconds / 60)}m ${totalSeconds % 60}s`
}

function deployedLabel() {
  const date = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  return `${date} • ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })}`
}

// Accumule les lignes de log et les écrit par lot, pour ne pas solliciter la base à chaque ligne
class BuildLog {
  constructor(deploymentId) {
    this.id = deploymentId
    this.queue = []
    // Les dernières lignes, pour expliquer un échec (voir buildHint)
    this.recent = []
    this.timer = setInterval(() => this.flush().catch(() => {}), 1000)
  }

  line(message, tone = 'default') {
    this.recent.push(message)
    if (this.recent.length > 80) this.recent.shift()
    this.queue.push({ time: clock(), message: message.slice(0, 300), tone })
  }

  async flush() {
    if (!this.queue.length) return
    const batch = this.queue.splice(0)
    const row = await prisma.deployment.findUnique({ where: { id: this.id }, select: { logs: true } })
    await prisma.deployment.update({
      where: { id: this.id },
      data: { logs: JSON.stringify([...JSON.parse(row.logs), ...batch]) },
    })
  }

  async close() {
    clearInterval(this.timer)
    await this.flush()
  }
}

// Une phrase qui explique les échecs les plus courants, d'après le message d'erreur et les dernières lignes du journal
function buildHint(message, lines) {
  const text = `${message}\n${lines.join('\n')}`
  // Services Docker : vérifiés d'abord, leurs messages ressemblent à ceux des autres builds
  if (/no Dockerfile at/.test(text)) return 'Deplay looks for the Dockerfile in the root directory of the project. Check the root directory and the Dockerfile path.'
  if (/did not answer HTTP requests/.test(text)) return 'Inside the container, the app must listen on 0.0.0.0 (not localhost) and on the container port: the one in EXPOSE, the port set on the project, or $PORT.'
  if (/container stopped while starting|could not start the container/.test(text)) return 'The container exited at startup: read its last output above. A missing environment variable, a wrong CMD, or a start command in an image without a shell are the usual causes.'
  if (/pull access denied|requested access to the resource is denied|unauthorized: authentication required|manifest unknown|name unknown|reading manifest/i.test(text)) return 'A base image (FROM) could not be downloaded: it does not exist, the tag is wrong, or it is private. Deplay can only pull public images.'
  if (/the image is .* GB and the limit/.test(text)) return 'Use a smaller base image (node:22-slim, python:3.12-slim, alpine) and a multi-stage build that copies only what the app needs at runtime.'
  if (/exec format error|no image found in manifest list for architecture/i.test(text)) return 'The image is built for another processor. The server runs linux/amd64: remove --platform from FROM, or use an amd64 image.'
  const script = /Missing script: "([^"]+)"/.exec(text)
  if (script) return `package.json has no "${script[1]}" script. If this project is a Node.js server, deploy it as a web service; if it is a static site, use a build command that exists.`
  if (/output directory ".*" not found/.test(text)) return 'The build did not create the output directory. Check which folder your build tool writes to (dist, build, out, public…).'
  if (/server output is not supported/.test(text)) return 'A website must be static. Use a static build (for example nuxt generate) or deploy the project as a web service.'
  if (/ENOENT[\s\S]{0,120}package\.json|Could not read package\.json/.test(text)) return 'There is no package.json in the root directory. Set the root directory to the folder that contains it.'
  if (/ERESOLVE|Could not resolve dependency/.test(text)) return 'Dependencies conflict (ERESOLVE). Try the install command "npm install --legacy-peer-deps".'
  if (/gyp ERR!|node-gyp/.test(text)) return 'A dependency needs to be compiled (Python, make and a C++ compiler), which the build image does not have. Replace it with a pure JavaScript package.'
  if (/heap out of memory|Killed|exit code 137/.test(text)) return 'The build ran out of memory. Reduce what the build does at once, or split it.'
  if (/the service did not listen on port/.test(text)) return 'The service must listen on the PORT environment variable on 0.0.0.0 (not localhost, not a fixed port).'
  if (/the service stopped right after starting|could not start the service/.test(text)) return 'The service crashed at startup: read its last output above (a missing dependency, a missing environment variable or a wrong start command are the usual causes).'
  if (/command not found|Cannot find module|not found: /.test(text)) return 'A command or module is missing. Check that the install command ran and that the tool is listed in package.json.'
  return ''
}

async function updateSteps(deploymentId, mutate) {
  const row = await prisma.deployment.findUnique({ where: { id: deploymentId }, select: { steps: true } })
  await prisma.deployment.update({
    where: { id: deploymentId },
    data: { steps: JSON.stringify(mutate(JSON.parse(row.steps))) },
  })
}

const setStep = (steps, key, status, duration) =>
  steps.map((step) => (step.key === key ? { ...step, status, duration: duration ?? step.duration } : step))

// Environnement minimal pour le code du projet : aucun secret du worker (DATABASE_URL, clés Clerk, CMS…)
function buildEnv() {
  return {
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    HOME: process.env.HOME ?? '',
    LANG: process.env.LANG ?? 'en_US.UTF-8',
    CI: '1',
    GIT_TERMINAL_PROMPT: '0',
  }
}

// Authentification git pour un dépôt privé : l'en-tête est passé par l'environnement, jamais dans la ligne de commande
function gitAuthEnv(token) {
  const basic = Buffer.from(`x-access-token:${token}`).toString('base64')
  return {
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
  }
}

// Branches d'un dépôt distant : la branche par défaut (HEAD) et la liste. `ls-remote` ne clone rien ; null si le dépôt est injoignable
// (dépôt privé sans jeton, nom faux…) : le clone qui suit donnera alors sa propre erreur.
async function remoteBranches(repository, cloneToken, workDir, log) {
  const lines = []
  const capture = { id: log.id, line: (text) => lines.push(text) }
  try {
    await run('git', ['ls-remote', '--symref', `https://github.com/${repository}.git`, 'HEAD', 'refs/heads/*'], {
      cwd: workDir,
      log: capture,
      sandbox: { image: CLONE_IMAGE, workDir },
      env: cloneToken ? gitAuthEnv(cloneToken) : {},
    })
  } catch {
    return null
  }
  let head = ''
  const branches = []
  for (const line of lines) {
    const symref = /^ref: refs\/heads\/(\S+)\s+HEAD$/.exec(line.trim())
    if (symref) head = symref[1]
    const ref = /^[0-9a-f]{40,64}\s+refs\/heads\/(\S+)$/.exec(line.trim())
    if (ref) branches.push(ref[1])
  }
  return { head: head || (branches.includes('main') ? 'main' : branches.includes('master') ? 'master' : branches[0] ?? ''), branches }
}

// Supprime les liens symboliques d'un dossier source : un dépôt ou un upload ne doit pas pointer ailleurs
async function removeSymlinks(dir, log) {
  let removed = 0
  const walk = async (current) => {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const path = join(current, entry.name)
      if (entry.isSymbolicLink()) {
        await rm(path, { force: true })
        removed++
      } else if (entry.isDirectory()) {
        await walk(path)
      }
    }
  }
  await walk(dir)
  if (removed) log.line(`Removed ${removed} symbolic link${removed > 1 ? 's' : ''} for security`, 'muted')
}

// Donne le dossier au utilisateur du conteneur (utile quand le worker tourne en root)
async function chownTree(dir) {
  if (process.getuid?.() !== 0) return
  await chown(dir, SANDBOX_UID, SANDBOX_GID)
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) await chownTree(path)
    else await chown(path, SANDBOX_UID, SANDBOX_GID).catch(() => {})
  }
}

// Commande docker : seul workDir est monté, sans secret, avec des limites de ressources (sauf memory/cpus "unlimited" :
// un administrateur sur son propre projet, voir isAdminOwner — aucun --memory/--cpus, donc aucun plafond artificiel)
function dockerArgs({ image, name, workDir, cwd, command, args, envArgs = [], cpus = BUILD_CPUS, memory = BUILD_MEMORY, cacheDir }) {
  const inside = cwd === workDir ? '/work' : `/work/${cwd.slice(workDir.length + 1)}`
  return [
    'run', '--rm', '--name', name,
    '--user', `${SANDBOX_UID}:${SANDBOX_GID}`,
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '--read-only', '--tmpfs', '/tmp:rw,exec,nosuid,size=1g',
    ...(memory !== 'unlimited' ? ['--memory', memory, '--memory-swap', memory] : []),
    ...(cpus !== 'unlimited' ? ['--cpus', cpus] : []),
    '--pids-limit', BUILD_PIDS,
    '-v', `${workDir}:/work`, '-w', inside,
    ...(cacheDir ? ['-v', `${cacheDir}:/npm-cache`, '-e', 'npm_config_cache=/npm-cache'] : []),
    '-e', 'HOME=/tmp', '-e', 'CI=1', '-e', 'GIT_TERMINAL_PROMPT=0', '-e', 'LANG=C.UTF-8',
    // Variables du projet : fichier privé (--env-file), jamais l'environnement de podman (voir container-env.mjs)
    ...envArgs,
    '--entrypoint', command, image, ...args,
  ]
}

// Lance une commande et renvoie une erreur si elle échoue ou dépasse le délai.
// `sandbox` ({ image, workDir }) l'exécute dans un conteneur quand l'isolation est active.
// Sans `sandbox`, la commande tourne sur l'hôte avec `env` dans son environnement : n'y mettre que des valeurs de Deplay, jamais celles d'un projet.
async function run(command, args, { cwd, log, sandbox, env = {}, timeoutMs = COMMAND_TIMEOUT_MS, ignore = null }) {
  const isolated = sandbox && ISOLATION === 'docker'
  const prepared = isolated ? await containerEnv(env) : null
  try {
    return await runPrepared(command, args, { cwd, log, sandbox, env, timeoutMs, isolated, prepared, ignore })
  } finally {
    await prepared?.cleanup()
  }
}

function runPrepared(command, args, { cwd, log, sandbox, env, timeoutMs, isolated, prepared, ignore }) {
  return new Promise((done, fail) => {
    if (log?.id && cancelled.has(log.id)) return fail(new Error('cancelled by an administrator'))
    const name = `deplay-build-${randomBytes(6).toString('hex')}`
    // GIT_TERMINAL_PROMPT=0 : git échoue au lieu d'attendre un identifiant sur un dépôt inconnu
    const child = isolated
      ? spawn('docker', dockerArgs({ image: sandbox.image, name, workDir: sandbox.workDir, cwd, command, args, envArgs: prepared.args, cpus: sandbox.cpus, memory: sandbox.memory, cacheDir: sandbox.cacheDir }), { env: { ...buildEnv(), ...prepared.env } })
      : spawn(command, args, { cwd, env: { ...buildEnv(), ...env } })

    // L'administration peut arrêter ce build : on garde de quoi tuer ce processus
    const handle = { kill: () => { if (isolated) spawn('docker', ['kill', name], { stdio: 'ignore' }); child.kill('SIGKILL') } }
    if (log?.id) {
      if (!runsByDeployment.has(log.id)) runsByDeployment.set(log.id, new Set())
      runsByDeployment.get(log.id).add(handle)
    }
    const forget = () => { if (log?.id) runsByDeployment.get(log.id)?.delete(handle) }

    const timer = setTimeout(() => {
      forget()
      if (isolated) spawn('docker', ['kill', name], { stdio: 'ignore' })
      child.kill('SIGKILL')
      fail(new Error(`timed out after ${timeoutMs / 60000} minutes`))
    }, timeoutMs)

    const forward = (tone) => (chunk) =>
      chunk
        .toString()
        .split('\n')
        .filter((line) => line && !(ignore && ignore.test(line)))
        .forEach((line) => log.line(line, tone))

    child.stdout.on('data', forward('default'))
    child.stderr.on('data', forward('muted'))
    child.on('error', (error) => {
      clearTimeout(timer)
      forget()
      fail(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      forget()
      if (log?.id && cancelled.has(log.id)) fail(new Error('cancelled by an administrator'))
      else if (code === 0) done()
      else fail(new Error(`"${[command, ...args].join(' ')}" exited with code ${code}`))
    })
  })
}

// Publie un site statique : copie du dossier de sortie dans SITES_DIR/<nom>, servi par nginx
async function publishStatic(deploymentId, outDir, log, name) {
  const target = join(SITES_DIR, name)
  await rm(target, { recursive: true, force: true })
  await cp(outDir, target, { recursive: true })
  await run('chmod', ['-R', 'u+rwX,go+rX', target], { cwd: SITES_DIR, log })
  log.line(`Published static site at https://${name}.${SITE_DOMAIN}`, 'success')

  running.set(deploymentId, {
    stop: async () => {},
    dir: outDir,
    cleanup: async () => rm(target, { recursive: true, force: true }),
  })
  return `https://${name}.${SITE_DOMAIN}`
}

// Capture d'écran du site publié. Un échec n'annule pas le déploiement : le site reste en ligne sans image.
async function captureThumbnail(projectId, url, log) {
  await mkdir(THUMBNAILS_DIR, { recursive: true })
  // Dossier de capture : le script et playwright-core (les navigateurs sont dans l'image)
  const captureDir = new URL('./capture', import.meta.url).pathname
  const name = `deplay-thumb-${randomBytes(6).toString('hex')}`
  const args =
    ISOLATION === 'docker'
      ? [
          'run', '--rm', '--name', name,
          '--user', `${SANDBOX_UID}:${SANDBOX_GID}`,
          '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
          '--memory', '1g', '--cpus', '1', '--pids-limit', '256', '--shm-size', '512m',
          '--tmpfs', '/tmp:rw,exec,nosuid,size=512m',
          '-e', 'HOME=/tmp',
          '-v', `${THUMBNAILS_DIR}:/out`, '-v', `${captureDir}:/work:ro`,
          '--entrypoint', 'node', THUMBNAIL_IMAGE, '/work/capture-thumbnail.mjs', url, `/out/${projectId}.jpg`,
        ]
      : null
  try {
    if (!args) throw new Error('thumbnails need BUILD_ISOLATION=docker')
    await new Promise((done, fail) => {
      const child = spawn('docker', args, { env: buildEnv() })
      let stderr = ''
      child.stderr.on('data', (chunk) => (stderr += chunk))
      const timer = setTimeout(() => {
        spawn('docker', ['kill', name], { stdio: 'ignore' })
        child.kill('SIGKILL')
      }, 120000)
      child.on('error', fail)
      child.on('close', (code) => {
        clearTimeout(timer)
        // La fin de l'erreur du conteneur indique la cause (droits, image, réseau)
        code === 0 ? done() : fail(new Error(`capture exited with ${code}: ${stderr.trim().split('\n').slice(-2).join(' ').slice(0, 240)}`))
      })
    })
    await prisma.project.update({ where: { id: projectId }, data: { thumbnailAt: new Date() } })
    log.line('Captured a preview image', 'muted')
  } catch (error) {
    log.line(`Preview image not captured: ${error.message}`, 'muted')
  }
}

// Variables du projet (JSON en base) : les noms système sont ignorés, même si l'API les a laissés passer
const RESERVED_ENV = new Set(['PATH', 'HOME', 'LANG', 'CI', 'HOSTNAME', 'NODE_OPTIONS', 'LD_PRELOAD', 'LD_LIBRARY_PATH'])
function projectEnvironment(json) {
  const result = {}
  for (const { key, value } of readEnvVars(json)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || RESERVED_ENV.has(key) || key.startsWith('npm_config_') || key.startsWith('GIT_')) continue
    result[key] = String(value)
  }
  return result
}

// Dossier de cache npm d'un compte, créé à la demande
async function accountCacheDir(ownerKey) {
  const safe = ownerKey.replace(/[^A-Za-z0-9_-]/g, '_')
  const dir = join(BUILD_CACHE_DIR, safe, 'npm')
  await mkdir(dir, { recursive: true })
  if (process.getuid?.() === 0) await chown(dir, SANDBOX_UID, SANDBOX_GID)
  return dir
}

// Taille totale d'un dossier, en octets
async function dirSize(dir, exclude = []) {
  let total = 0
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (exclude.includes(entry.name)) continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) total += await dirSize(path, exclude)
    else if (entry.isFile()) total += (await stat(path)).size
  }
  return total
}

// Services : réseau et conteneurs
function portIsFree(port) {
  return new Promise((done) => {
    const probe = createNetServer()
    probe.once('error', () => done(false))
    probe.listen(port, '127.0.0.1', () => probe.close(() => done(true)))
  })
}

// Attend que le port local réponde. `alive` (facultatif) est vérifié toutes les 3 s : un conteneur arrêté n'ouvrira plus son port,
// inutile d'attendre la fin du délai (erreur « stopped »).
function waitForPort(port, timeoutMs = 20000, alive = null) {
  const started = Date.now()
  let lastCheck = started
  return new Promise((done, fail) => {
    const attempt = async () => {
      if (alive && Date.now() - lastCheck > 3000) {
        lastCheck = Date.now()
        if (!(await alive())) return fail(new Error('stopped'))
      }
      const socket = connect(port, '127.0.0.1')
      socket.once('connect', () => {
        socket.end()
        done()
      })
      socket.once('error', () => {
        socket.destroy()
        if (Date.now() - started > timeoutMs) fail(new Error(`port ${port} did not open in time`))
        else setTimeout(attempt, 300)
      })
    }
    attempt()
  })
}

// Appel à docker/podman : code de retour et sorties
function docker(args, env = {}) {
  return new Promise((done) => {
    const child = spawn('docker', args, { env: { ...buildEnv(), ...env } })
    let out = ''
    let err = ''
    child.stdout.on('data', (chunk) => (out += chunk))
    child.stderr.on('data', (chunk) => (err += chunk))
    child.on('error', (error) => done({ code: -1, out, err: error.message }))
    child.on('close', (code) => done({ code, out: out.trim(), err: err.trim() }))
  })
}

const serviceName = (projectId) => `${SERVICE_PREFIX}${projectId}`

async function readRoutes() {
  return JSON.parse(await readFile(ROUTES_FILE, 'utf8').catch(() => '[]'))
}

async function writeRoutes(names) {
  await mkdir(dirname(ROUTES_FILE), { recursive: true })
  await writeFile(ROUTES_FILE, JSON.stringify([...new Set(names)]))
}

// Expose le service sur https://<nom>.<domaine> ; un échec ne bloque pas le service (il reste joignable en local)
async function routeService(name, port, log) {
  const ok = await new Promise((done) => {
    const child = spawn('sudo', ['-n', SERVICE_ROUTE_SCRIPT, 'set', name, String(port)], { env: buildEnv() })
    let err = ''
    child.stderr.on('data', (chunk) => (err += chunk))
    child.on('error', () => done(false))
    child.on('close', (code) => {
      if (code === 0) log.line(`Public route: https://${name}.${SITE_DOMAIN}`, 'success')
      else log.line(`Public route not created: ${err.trim().slice(0, 200)}`, 'muted')
      done(code === 0)
    })
  })
  if (ok) await writeRoutes([...(await readRoutes()), name])
  return ok
}

async function unrouteService(name) {
  const ok = await new Promise((done) => {
    const child = spawn('sudo', ['-n', SERVICE_ROUTE_SCRIPT, 'remove', name], { env: buildEnv() })
    child.on('error', () => done(false))
    child.on('close', (code) => done(code === 0))
  })
  if (ok) await writeRoutes((await readRoutes()).filter((item) => item !== name))
  return ok
}

// Port du service : garde le précédent s'il est libre, sinon en choisit un autre dans la plage
async function allocateServicePort(projectId, preferred) {
  const taken = new Set(
    (await prisma.project.findMany({
      where: { type: 'webservice', port: { not: null }, id: { not: projectId } },
      select: { port: true },
    })).map((row) => row.port),
  )
  if (preferred && !taken.has(preferred) && (await portIsFree(preferred))) return preferred
  for (let attempt = 0; attempt < 200; attempt++) {
    const port = SERVICE_PORTS.min + Math.floor(Math.random() * (SERVICE_PORTS.max - SERVICE_PORTS.min + 1))
    if (!taken.has(port) && (await portIsFree(port))) return port
  }
  throw new Error('no free port for the web service')
}

// Lance le service dans un conteneur jetable, avec ses variables, son port et sa commande de démarrage.
// `release` est le dossier de la version (Node, Python) ou « image:<référence> » pour un service Docker.
async function startService(project, release, port, log) {
  const image = releaseImage(release)
  if (image) return startDockerService(project, image, port, log)

  const appDir = release
  const name = serviceName(project.id)
  if (!project.startCommand) throw new Error('the web service needs a start command')

  const root = buildRootOf(appDir) || appDir
  const serviceCwd = join('/work', relative(root, appDir)).replace(/\/$/, '') || '/work'
  await docker(['rm', '-f', name])
  const database = await databases.linkFor(project.id)
  const env = {
    ...runtimeEnvOf(project),
    ...serviceEnvironment(project),
    ...database.env,
    PORT: String(port),
    HOST: '0.0.0.0',
    NODE_ENV: 'production',
    CI: '1',
  }
  // Administrateur sur son propre service : aucun --memory/--cpus, donc aucun plafond artificiel (voir isAdminOwner)
  const unlimited = isAdminOwner(project.ownerId)
  const prepared = await containerEnv(env)
  let result
  try {
    result = await docker(
      [
        // Journaux lisibles par « logs » : le pilote journald (défaut sur ce VPS) ne les renvoie pas
        'run', '-d', '--name', name, '--log-driver', 'k8s-file', '--init',
        '--user', `${SANDBOX_UID}:${SANDBOX_GID}`,
        '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
        '--read-only', '--tmpfs', '/tmp:rw,exec,nosuid,size=256m',
        ...(unlimited ? [] : ['--memory', WEB_MEMORY, '--memory-swap', WEB_MEMORY, '--cpus', WEB_CPUS]),
        '--pids-limit', BUILD_PIDS,
        '-p', `127.0.0.1:${port}:${port}`,
        ...database.networkArgs,
        // Lecture-écriture sur le dossier de l'application seulement : les services écrivent souvent des fichiers (base, uploads)
        // Même point de montage que les builds (/work) : la racine du build contient aussi les paquets Python
        '-v', `${root}:/work`, '-w', serviceCwd,
        '-e', 'HOME=/tmp',
        ...prepared.args,
        '--entrypoint', 'sh', imageOf(project), '-c', project.startCommand,
      ],
      prepared.env,
    )
  } finally {
    await prepared.cleanup()
  }
  if (result.code !== 0) throw new Error(`could not start the service: ${result.err.split('\n').slice(-2).join(' ')}`)

  log.line(`Starting service on port ${port}`)
  await confirmStarted(project, port, port, log, 20_000)
  log.line(`Web service running on port ${port}`, 'success')
  return `http://127.0.0.1:${port}`
}

// Variables données au service : celles du projet, et le secret des tâches planifiées (le service le compare à l'en-tête
// x-deplay-cron-secret qu'elles envoient)
function serviceEnvironment(project) {
  return {
    ...projectEnvironment(project.envVars),
    ...(project.cronSecret ? { DEPLAY_CRON_SECRET: openSecret(project.cronSecret) } : {}),
  }
}

// Recopie la sortie du conteneur dans le journal (avant sa suppression) et rend la ligne qui explique l'échec
async function reportStartupOutput(name, log) {
  const output = await docker(['logs', '--tail', '60', name])
  const { lines, summary } = startupOutput(`${output.out}\n${output.err}`)
  for (const line of lines) log.line(line, 'muted')
  return summary
}

// Le service écoute-t-il, et son conteneur tourne-t-il encore ? Sinon il est supprimé et l'erreur cite ses dernières lignes.
async function confirmStarted(project, hostPort, containerPort, log, timeoutMs) {
  const name = serviceName(project.id)
  const explain = () => reportStartupOutput(name, log)
  try {
    await waitForPort(hostPort, timeoutMs, () => serviceRunning(project.id))
  } catch (error) {
    const tail = await explain()
    await docker(['rm', '-f', name])
    if (error.message === 'stopped') throw new Error(`the service stopped right after starting. Last output: ${tail || '(nothing)'}`)
    throw new Error(`the service did not listen on port ${containerPort}. Last output: ${tail || '(nothing)'}`)
  }
  // Le port peut répondre même si le conteneur s'est arrêté (le relais de Podman reste ouvert) : on vérifie le conteneur
  await new Promise((done) => setTimeout(done, 1500))
  if (!(await serviceRunning(project.id))) {
    const tail = await explain()
    await docker(['rm', '-f', name])
    throw new Error(`the service stopped right after starting. Last output: ${tail || '(nothing)'}`)
  }
}

// ───────────── web services Docker ─────────────
// L'image est construite depuis le Dockerfile du projet (une par version, pour revenir en arrière sans rebuild), puis lancée avec
// les limites des autres services : mémoire, CPU, processus, capacités réduites, root du conteneur = sous-UID de l'hôte.
// Le système de fichiers du conteneur reste modifiable (beaucoup d'images écrivent dans /var, /run…) mais sa taille est surveillée ;
// les données à garder vont dans /data, un dossier par projet, compté dans le stockage du compte.

// Moteur de conteneurs : Podman (serveur) ou Docker (poste de développement). Quelques options n'existent que chez Podman.
let enginePromise = null
function engine() {
  enginePromise ??= docker(['--version']).then((result) => (/podman/i.test(result.out) ? 'podman' : 'docker'))
  return enginePromise
}

async function uidMap() {
  const value = DOCKER_UIDMAP ?? ((await engine()) === 'podman' ? '0:1:65536' : '')
  return /^\d+:\d+:\d+$/.test(value) ? value : ''
}

// Avertissements de Podman sans intérêt pour l'utilisateur (no-new-privileges empêche les capacités « ambiantes », c'est voulu)
// Messages de Podman sans intérêt pour l'utilisateur (copie des couches de l'image finale, capacités absentes en rootless)
const BUILD_NOISE = /can't raise ambient capability|^Getting image source signatures$|^Copying (blob|config) sha256:|^Writing manifest to image destination$/

const IMAGE_RELEASE = 'image:'
const releaseImage = (release) => (String(release ?? '').startsWith(IMAGE_RELEASE) ? String(release).slice(IMAGE_RELEASE.length) : '')
const imageTag = (projectId, deploymentId) => `${DOCKER_IMAGE_PREFIX}${projectId}:${deploymentId}`
const isDockerService = (project) => project?.type === 'webservice' && project?.runtime === 'docker'

async function imageExists(image) {
  return (await docker(['image', 'inspect', '--format', '{{.Id}}', image])).code === 0
}

// Une version conservée existe-t-elle encore ? (image Docker, ou dossier de build / copie publiée)
async function releaseAvailable(release) {
  const image = releaseImage(release)
  if (image) return imageExists(image)
  return release ? Boolean((await stat(release).catch(() => null))?.isDirectory()) : false
}

// Commande lancée dans l'espace utilisateur rootless : les fichiers de /data appartiennent à des sous-UID, que le worker ne peut
// ni lire ni supprimer directement
async function asContainerOwner(command, args) {
  if ((await engine()) === 'podman') return docker(['unshare', command, ...args])
  return new Promise((done) => {
    const child = spawn(command, args, { env: buildEnv() })
    let out = ''
    child.stdout.on('data', (chunk) => (out += chunk))
    child.on('error', () => done({ code: -1, out: '' }))
    child.on('close', (code) => done({ code, out: out.trim() }))
  })
}

async function serviceDataDir(projectId) {
  const dir = join(SERVICE_DATA_DIR, projectId)
  await mkdir(dir, { recursive: true })
  return dir
}

async function dataBytes(dir) {
  if (!(await stat(dir).catch(() => null))) return 0
  const result = await asContainerOwner('du', ['-sb', dir])
  const bytes = Number(result.out.split(/\s+/)[0])
  if (result.code === 0 && Number.isFinite(bytes)) return bytes
  return dirSize(dir).catch(() => 0)
}

async function removeDataDir(projectId) {
  const dir = join(SERVICE_DATA_DIR, projectId)
  if (!(await stat(dir).catch(() => null))) return
  await asContainerOwner('rm', ['-rf', dir])
  await rm(dir, { recursive: true, force: true }).catch(() => {})
}

// Construit l'image d'une version. Les variables du projet servent aux ARG du même nom ; elles passent par un fichier privé
// (--build-arg-file), jamais par l'environnement de podman ni par sa ligne de commande.
async function buildDockerImage(project, deploymentId, appDir, log) {
  const dockerfile = normalizeDockerfilePath(project.dockerfile)
  if (!dockerfile) throw new Error(`invalid Dockerfile path "${project.dockerfile}"`)
  const file = resolve(appDir, dockerfile)
  if (!file.startsWith(appDir + sep)) throw new Error('the Dockerfile is outside the project')
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) throw new Error(`no Dockerfile at "${dockerfile}" in the root directory. Add one, or change the Dockerfile path of the project`)
  if (info.size > 1024 * 1024) throw new Error('the Dockerfile is larger than 1 MB')

  const tag = imageTag(project.id, deploymentId)
  const unlimited = isAdminOwner(project.ownerId)
  const podman = (await engine()) === 'podman'
  const map = await uidMap()

  // Seules les variables qui correspondent à un ARG du Dockerfile sont passées au build : les autres (souvent des secrets d'exécution)
  // n'ont rien à y faire
  const declared = new Set(describeDockerfile(await readFile(file, 'utf8')).args.map((arg) => arg.name))
  const buildArgs = []
  let argsDir = ''
  const env = Object.fromEntries(Object.entries(projectEnvironment(project.envVars)).filter(([key]) => declared.has(key)))
  const single = Object.entries(env).filter(([, value]) => !/[\r\n]/.test(value))
  if (single.length < Object.keys(env).length) log.line('Build arguments with several lines are not passed to the build.', 'muted')
  if (single.length) log.line(`Build arguments from the project variables: ${single.map(([key]) => key).join(', ')}`, 'muted')
  if (single.length && podman) {
    argsDir = await mkdtemp(join(tmpdir(), 'deplay-args-'))
    await writeFile(join(argsDir, 'args'), `${single.map(([key, value]) => `${key}=${value}`).join('\n')}\n`, { mode: 0o600 })
    buildArgs.push('--build-arg-file', join(argsDir, 'args'))
  } else if (single.length) {
    // Docker (développement local) n'a pas --build-arg-file
    for (const [key, value] of single) buildArgs.push('--build-arg', `${key}=${value}`)
  }

  const args = [
    'build', '--file', file, '--tag', tag,
    '--label', `deplay.project=${project.id}`, '--label', `deplay.deployment=${deploymentId}`,
    '--security-opt', 'no-new-privileges',
    ...(podman ? ['--pull=missing'] : []),
    // Les RUN tournent comme root du conteneur = un uid sans droits sur l'hôte (pas l'utilisateur deplay).
    // Avec ce mappage, Podman réécrit les propriétaires de chaque couche intermédiaire : 69 s au lieu de 4 s pour un petit projet,
    // même avec le cache. --layers=false ne garde que l'image finale (pas de cache entre deux builds, mais 4 s).
    ...(podman && map ? ['--userns-uid-map', map, '--userns-gid-map', map, '--layers=false'] : []),
    ...(unlimited ? [] : ['--memory', DOCKER_BUILD_MEMORY, '--memory-swap', DOCKER_BUILD_MEMORY, '--cpu-period', '100000', '--cpu-quota', String(Math.round(DOCKER_BUILD_CPUS * 100000))]),
    ...buildArgs,
    appDir,
  ]
  log.line(`$ docker build -f ${dockerfile} .`)
  log.line(unlimited
    ? 'Isolation: rootless container build (admin account — no memory/CPU cap)'
    : `Isolation: rootless container build (${DOCKER_BUILD_MEMORY} RAM, ${DOCKER_BUILD_CPUS} CPU, stopped after ${DOCKER_BUILD_TIMEOUT_MS / 60000} minutes)`, 'muted')
  try {
    await run('docker', args, { cwd: appDir, log, timeoutMs: DOCKER_BUILD_TIMEOUT_MS, ignore: BUILD_NOISE })
  } catch (error) {
    await docker(['rmi', '-f', tag])
    throw error
  } finally {
    if (argsDir) await rm(argsDir, { recursive: true, force: true }).catch(() => {})
  }

  const inspect = await docker(['image', 'inspect', '--format', '{{.Size}}', tag])
  const size = Number(inspect.out)
  if (inspect.code !== 0 || !Number.isFinite(size)) throw new Error('the image was not created')
  log.line(`Image built (${Math.round(size / 1e6)} MB)`, 'muted')
  if (!unlimited && size > DOCKER_IMAGE_MAX_BYTES) {
    await docker(['rmi', '-f', tag])
    throw new Error(`the image is ${(size / 1e9).toFixed(2)} GB and the limit is ${(DOCKER_IMAGE_MAX_BYTES / 1e9).toFixed(1)} GB. Use a smaller base image (-slim, -alpine) or a multi-stage build`)
  }
  if (podman && map) {
    // Le premier conteneur d'une image avec ce mappage copie ses couches avec d'autres propriétaires (10 à 20 s).
    // On le fait ici, pendant que l'ancienne version sert encore le trafic, plutôt qu'entre l'arrêt de l'ancienne et le démarrage de la nouvelle.
    const warm = `${CONTAINER_PREFIX}warm-${deploymentId}`
    log.line('Preparing the image for the isolated user', 'muted')
    const created = await docker(['create', '--name', warm, '--uidmap', map, '--gidmap', map, tag])
    await docker(['rm', '-f', warm])
    if (created.code !== 0) log.line('The image could not be prepared in advance; the first start will take longer.', 'muted')
  }
  return tag
}

// Lance un service Docker depuis l'image d'une version
async function startDockerService(project, image, port, log) {
  const name = serviceName(project.id)
  const inspect = await docker(['image', 'inspect', '--format', '{{json .Config.ExposedPorts}}', image])
  if (inspect.code !== 0) throw new Error('the image of this version was removed. Redeploy to build it again')
  let exposed = []
  try { exposed = Object.keys(JSON.parse(inspect.out || 'null') ?? {}) } catch { /* image sans ports déclarés */ }
  const target = resolveContainerPort(project.containerPort, exposed)
  if (target.source === 'project') log.line(`Container port: ${target.port} (project setting)`, 'muted')
  else if (target.source === 'image') log.line(`Container port: ${target.port} (EXPOSE in the image)`, 'muted')
  else if (target.source === 'image-first') log.line(`Container port: ${target.port}, the first of the ports exposed by the image (${target.candidates.join(', ')}). Set the port of the project to choose another one.`, 'muted')
  else log.line(`Container port: ${target.port} (default: the image exposes no port). The app must listen on $PORT or on ${target.port}.`, 'muted')

  const podman = (await engine()) === 'podman'
  const map = await uidMap()
  const unlimited = isAdminOwner(project.ownerId)
  const dataDir = await serviceDataDir(project.id)
  // PORT : le port du conteneur, pour les applications qui le lisent. Les autres variables d'exécution (NODE_ENV…) restent celles de l'image.
  const database = await databases.linkFor(project.id)
  const env = { ...serviceEnvironment(project), ...database.env, PORT: String(target.port) }
  log.line(`Starting the container (public traffic goes to port ${target.port})`)
  await docker(['rm', '-f', name])
  const prepared = await containerEnv(env)
  let result
  try {
    result = await docker(
      [
        'run', '-d', '--name', name,
        // Un petit init en PID 1 transmet SIGTERM : sans lui, une application qui ne gère pas ce signal (node server.js…) n'est
        // tuée qu'au bout du délai d'arrêt, et chaque redéploiement coupe le service 10 s de plus.
        '--init',
        ...(podman ? ['--log-driver', 'k8s-file'] : []),
        '--label', `deplay.project=${project.id}`, '--label', 'deplay.kind=docker',
        ...(podman && map ? ['--uidmap', map, '--gidmap', map] : []),
        '--cap-drop', 'ALL', ...DOCKER_CAPS.flatMap((cap) => ['--cap-add', cap]),
        '--security-opt', 'no-new-privileges',
        '--tmpfs', '/tmp:rw,exec,nosuid,size=256m',
        ...(unlimited ? [] : ['--memory', WEB_MEMORY, '--memory-swap', WEB_MEMORY, '--cpus', WEB_CPUS]),
        '--pids-limit', BUILD_PIDS,
        '--stop-timeout', '10',
        '-p', `127.0.0.1:${port}:${target.port}`,
        ...database.networkArgs,
        // :U donne le dossier à l'utilisateur de l'image (Podman), qu'elle tourne en root ou non
        '-v', `${dataDir}:${DATA_MOUNT}${podman ? ':U' : ''}`,
        ...prepared.args,
        // Commande de démarrage facultative : elle remplace le CMD (et l'ENTRYPOINT) de l'image, et demande un shell dans l'image
        ...(project.startCommand ? ['--entrypoint', 'sh', image, '-c', project.startCommand] : [image]),
      ],
      prepared.env,
    )
  } finally {
    await prepared.cleanup()
  }
  if (result.code !== 0) throw new Error(`could not start the container: ${result.err.split('\n').slice(-2).join(' ')}`)

  await confirmStarted(project, port, target.port, log, DOCKER_START_TIMEOUT_MS)
  await waitForHttp(port, DOCKER_START_TIMEOUT_MS, () => serviceRunning(project.id)).catch(async (error) => {
    const lines = await reportStartupOutput(name, log)
    await docker(['rm', '-f', name])
    throw new Error(error.message === 'stopped'
      ? `the container stopped while starting. Last output: ${lines || '(nothing)'}`
      : `the container did not answer HTTP requests on port ${target.port}. Check that the app listens on 0.0.0.0:${target.port} (or on $PORT). Last output: ${lines || '(nothing)'}`)
  })
  log.line('Web service running', 'success')
  return `http://127.0.0.1:${port}`
}

// Le relais de port de Podman accepte la connexion avant que l'application écoute : on attend une vraie réponse HTTP (n'importe quel code)
function waitForHttp(port, timeoutMs, alive) {
  const started = Date.now()
  let lastCheck = started
  return new Promise((done, fail) => {
    const attempt = async () => {
      if (Date.now() - lastCheck > 3000) {
        lastCheck = Date.now()
        if (!(await alive())) return fail(new Error('stopped'))
      }
      // Un essai ne se conclut qu'une fois (timeout puis error, par exemple)
      let settled = false
      const request = httpRequest({ host: '127.0.0.1', port, path: '/', method: 'GET', timeout: 3000, headers: { 'user-agent': 'deplay-health' } }, (response) => {
        response.resume()
        if (settled) return
        settled = true
        done(response.statusCode)
      })
      const retry = () => {
        if (settled) return
        settled = true
        request.destroy()
        if (Date.now() - started > timeoutMs) fail(new Error('timeout'))
        else setTimeout(attempt, 500)
      }
      request.once('timeout', retry)
      request.once('error', retry)
      request.end()
    }
    attempt()
  })
}

async function serviceRunning(projectId) {
  const result = await docker(['inspect', '-f', '{{.State.Running}}', serviceName(projectId)])
  return result.code === 0 && result.out === 'true'
}

// Relance les services qui se sont arrêtés (crash, redémarrage de la machine)
async function keepServicesRunning() {
  const projects = await prisma.project.findMany({
    where: { type: 'webservice', status: 'live', port: { not: null } },
  })
  for (const project of projects) {
    if (await serviceRunning(project.id)) continue
    const current = await prisma.deployment.findFirst({
      where: { projectId: project.id, status: 'deployed' },
      orderBy: { createdAt: 'desc' },
    })
    if (!current?.buildDir) continue
    const note = { line: (message) => console.log(`[${clock()}] ${project.name}: ${message}`) }
    try {
      await startService(project, current.buildDir, project.port, note)
      await routeService(project.name, project.port, note)
    } catch (error) {
      console.warn(`[${clock()}] could not restart ${project.name}: ${error.message}`)
    }
  }
}

// Services dont la base vient d'être créée, restaurée, supprimée ou a changé de mot de passe : ils relisent leurs variables au démarrage.
// Un projet en cours de build n'est pas touché, son nouveau conteneur les aura.
async function restartLinkedServices() {
  if (!servicesToRestart.size) return false
  const ids = [...servicesToRestart]
  servicesToRestart.clear()
  const projects = await prisma.project.findMany({ where: { id: { in: ids }, type: 'webservice', status: 'live' }, select: { id: true } })
  for (const project of projects) await docker(['rm', '-f', serviceName(project.id)])
  return projects.length > 0
}

// Supprime les conteneurs de services dont le projet n'existe plus
async function cleanupOrphanServices() {
  // Routes nginx de services dont le projet a été supprimé (liste tenue par le worker)
  for (const name of await readRoutes()) {
    if (await prisma.project.findUnique({ where: { name }, select: { id: true } })) continue
    if (await unrouteService(name)) console.log(`[${clock()}] Removed route of deleted service ${name}`)
  }

  const listing = await docker(['ps', '-a', '--format', '{{.Names}}', '--filter', `name=${SERVICE_PREFIX}`])
  for (const name of listing.out.split('\n').filter(Boolean)) {
    const projectId = name.slice(SERVICE_PREFIX.length)
    if (await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } })) continue
    await docker(['rm', '-f', name])
    console.log(`[${clock()}] Removed service of deleted project ${projectId}`)
  }
}

// Images et dossiers /data des services Docker dont le projet a été supprimé (vérifié moins souvent : la liste des images est plus lente)
async function cleanupOrphanDockerData() {
  const images = await docker(['images', '--format', '{{.Repository}}:{{.Tag}}'])
  const gone = new Set()
  for (const image of images.out.split('\n').map((line) => line.trim()).filter((line) => line.startsWith(DOCKER_IMAGE_PREFIX))) {
    const projectId = image.slice(DOCKER_IMAGE_PREFIX.length).split(':')[0]
    if (gone.has(projectId) || !(await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } }))) {
      gone.add(projectId)
      await docker(['rmi', '-f', image])
      console.log(`[${clock()}] Removed image ${image} of deleted project ${projectId}`)
    }
  }
  for (const entry of await readdir(SERVICE_DATA_DIR, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory()) continue
    if (await prisma.project.findUnique({ where: { id: entry.name }, select: { id: true } })) continue
    await removeDataDir(entry.name)
    console.log(`[${clock()}] Removed /data of deleted project ${entry.name}`)
  }
  // Couches intermédiaires sans nom (anciens builds) : gardées 3 jours pour accélérer les builds suivants
  if ((await engine()) === 'podman') await docker(['image', 'prune', '-f', '--filter', 'until=72h'])
}

// Limites des services Docker en marche : fichiers écrits hors de /data (couche modifiable du conteneur) et taille de /data.
// La taille de /data est aussi recopiée dans le projet : elle compte dans le stockage du compte.
async function enforceDockerLimits() {
  const projects = await prisma.project.findMany({ where: { type: 'webservice', runtime: 'docker', status: 'live' } })
  if (!projects.length) return
  const listing = await docker(['ps', '--size', '--filter', 'label=deplay.kind=docker', '--format', '{{.Names}}\t{{.Size}}'])
  const writable = new Map(listing.out.split('\n').filter(Boolean).map((line) => {
    const [name, size] = line.split('\t')
    return [name, parseHumanSize(size)]
  }))
  for (const project of projects) {
    const stored = await dataBytes(join(SERVICE_DATA_DIR, project.id))
    if (stored !== project.outputBytes) await prisma.project.update({ where: { id: project.id }, data: { outputBytes: stored } })
    if (isAdminOwner(project.ownerId)) continue

    const written = writable.get(serviceName(project.id)) ?? 0
    const quota = await quotaFor(project.ownerId)
    let reason = ''
    if (written > DOCKER_WRITABLE_MAX_BYTES) {
      reason = `The container wrote ${(written / 1e9).toFixed(2)} GB outside ${DATA_MOUNT} (limit ${(DOCKER_WRITABLE_MAX_BYTES / 1e9).toFixed(1)} GB). Write files that must stay in ${DATA_MOUNT}, and send logs to the standard output instead of files.`
    } else if (stored > quota) {
      reason = `The ${DATA_MOUNT} folder of the service uses ${(stored / 1048576).toFixed(0)} MB, more than the whole storage of the account (${(quota / 1048576).toFixed(0)} MB).`
    }
    if (!reason) continue

    await docker(['rm', '-f', serviceName(project.id)])
    await markProject(project.id, { status: 'attention' })
    const current = await prisma.deployment.findFirst({ where: { projectId: project.id, status: 'deployed' }, orderBy: { createdAt: 'desc' } })
    if (current) {
      const log = new BuildLog(current.id)
      log.line(`Service stopped: ${reason}`, 'default')
      await log.close()
    }
    console.warn(`[${clock()}] Stopped ${project.name}: ${reason}`)
    await notify(prisma, project.ownerId, 'service.stopped', { project: project.name, projectId: project.id, reason })
  }
}

// Espace utilisé par le compte, hors ce projet : sources uploadées + sites publiés
async function storageUsedByOthers(ownerId, projectId) {
  if (!ownerId) return 0
  const others = await prisma.project.findMany({
    where: { ownerId, id: { not: projectId } },
    select: { sourceBytes: true, outputBytes: true },
  })
  return others.reduce((sum, row) => sum + row.sourceBytes + row.outputBytes, 0)
}

// Supprime les dossiers de sites dont le projet n'existe plus
async function cleanupOrphanSites() {
  const entries = await readdir(SITES_DIR, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^[a-z0-9-]{3,40}$/.test(entry.name)) continue
    const exists = await prisma.project.findUnique({ where: { name: entry.name }, select: { id: true } })
    if (exists) continue
    await rm(join(SITES_DIR, entry.name), { recursive: true, force: true })
    console.log(`[${clock()}] Removed site of deleted project ${entry.name}`)
  }
}

// Un dossier uploadé arrive avec son nom en racine (« mada/index.html ») : on remonte son contenu,
// pour que index.html, package.json et les commandes se trouvent à la racine du projet
async function flattenSingleFolder(dir) {
  for (;;) {
    const entries = await readdir(dir, { withFileTypes: true })
    if (entries.length !== 1 || !entries[0].isDirectory()) return

    const inner = join(dir, entries[0].name)
    const staging = `${inner}.staging`
    await rename(inner, staging)
    for (const entry of await readdir(staging)) {
      await rename(join(staging, entry), join(dir, entry))
    }
    await rm(staging, { recursive: true, force: true })
  }
}

// Dossier de build complet (créé par mkdtemp) qui contient un dossier publié, ex. « builds/app-x1y2/dist »
function buildRootOf(dir) {
  const root = resolve(dir)
  if (!root.startsWith(BUILDS_DIR + sep)) return ''
  return join(BUILDS_DIR, root.slice(BUILDS_DIR.length + 1).split(sep)[0])
}

// Racine d'une version conservée : le dossier du build complet (services, anciens sites) ou la copie publiée d'un site
function releaseRootOf(dir) {
  if (!dir) return ''
  const build = buildRootOf(dir)
  if (build) return build
  const root = resolve(dir)
  if (!root.startsWith(RELEASES_DIR + sep)) return ''
  return join(RELEASES_DIR, ...root.slice(RELEASES_DIR.length + 1).split(sep).slice(0, 2))
}

// Copie du dossier publié d'un site : c'est elle qui sert à republier (redémarrage, retour arrière), le dossier de build est ensuite supprimé
async function snapshotRelease(projectId, deploymentId, outDir) {
  const target = join(RELEASES_DIR, projectId, deploymentId)
  await rm(target, { recursive: true, force: true })
  await mkdir(dirname(target), { recursive: true })
  await cp(outDir, target, { recursive: true })
  return target
}

// Garde les versions les plus récentes de chaque projet (la version en ligne + celles qu'on peut restaurer) et supprime les autres.
// Une version est un dossier (sites, services Node et Python) ou une image (services Docker).
async function pruneReleases(project, log) {
  if (!project?.id) return
  const keep = 1 + (project.type === 'webservice' ? SERVICE_RELEASES_KEPT : RELEASES_KEPT)
  const rows = await prisma.deployment.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: 'desc' },
    select: { id: true, status: true, buildDir: true, logs: true },
  })
  const rootOf = (dir) => (releaseImage(dir) ? dir : releaseRootOf(dir))
  const keepRoots = new Set()
  for (const row of rows) {
    if (row.status !== 'deployed' || keepRoots.size >= keep) continue
    const root = rootOf(row.buildDir || buildDirFromLogs(row.logs))
    if (root) keepRoots.add(root)
  }
  const removed = new Set()
  for (const row of rows) {
    const dir = row.buildDir || buildDirFromLogs(row.logs)
    const root = rootOf(dir)
    if (!root || keepRoots.has(root)) continue
    if (!removed.has(root)) {
      const image = releaseImage(root)
      if (image) await docker(['rmi', '-f', image])
      else await rm(root, { recursive: true, force: true })
      removed.add(root)
      log.line(`Removed old version ${image || root}`, 'muted')
    }
    if (row.buildDir) await prisma.deployment.update({ where: { id: row.id }, data: { buildDir: '' } })
  }
  if (isDockerService(project)) await pruneProjectImages(project.id, keepRoots, log)
}

// Images d'un projet qu'aucune version conservée n'utilise (builds échoués, versions oubliées)
async function pruneProjectImages(projectId, keepRoots, log) {
  const prefix = `${DOCKER_IMAGE_PREFIX}${projectId}:`
  const building = new Set((await prisma.deployment.findMany({ where: { projectId, status: 'building' }, select: { id: true } })).map((row) => imageTag(projectId, row.id)))
  const listing = await docker(['images', '--format', '{{.Repository}}:{{.Tag}}'])
  for (const image of listing.out.split('\n').map((line) => line.trim()).filter((line) => line.startsWith(prefix))) {
    if (keepRoots.has(`${IMAGE_RELEASE}${image}`) || building.has(image)) continue
    await docker(['rmi', '-f', image])
    log.line(`Removed unused image ${image}`, 'muted')
  }
}

// Construit un déploiement et le publie, ou le marque comme échoué
async function build(deployment) {
  const started = Date.now()
  const log = new BuildLog(deployment.id)
  const cloneToken = deployment.cloneToken ?? null
  let project = null
  let workDir = ''
  const options = (() => { try { return JSON.parse(deployment.build || '{}') } catch { return {} } })()

  try {
    // Le jeton ne doit pas rester en base : on l'efface dès qu'il est lu
    if (cloneToken) await prisma.deployment.update({ where: { id: deployment.id }, data: { cloneToken: null } })

    project = deployment.projectId
      ? await prisma.project.findUnique({ where: { id: deployment.projectId } })
      : null
    if (!project) throw new Error('deployment is not linked to a project')

    // Retour arrière : on republie une version déjà construite, sans rien cloner ni construire
    if (options.rollbackOf) return await rollback(deployment, project, log, started, String(options.rollbackOf))

    await mkdir(BUILDS_DIR, { recursive: true })
    workDir = await mkdtemp(join(BUILDS_DIR, `${project.name}-`))
    log.line(`Working directory: ${workDir}`)

    // 1. Préparer le code
    if (project.source === 'upload') {
      log.line('Copying uploaded files')
      await cp(join(STORAGE_DIR, project.name), workDir, { recursive: true })
      await flattenSingleFolder(workDir)
    } else {
      if (!/^[\w.-]+\/[\w.-]+$/.test(project.repository)) throw new Error(`invalid repository "${project.repository}"`)
      await chownTree(workDir)
      // Branche : celle du projet si elle existe ; sinon la branche principale du dépôt (retenue dans le projet pour les prochains déploiements)
      const remote = await remoteBranches(project.repository, cloneToken, workDir, log)
      if (remote) {
        if (!remote.branches.length) throw new Error(`the repository ${project.repository} has no commits yet: push a first commit, then deploy again`)
        if (!project.branch || !remote.branches.includes(project.branch)) {
          const detected = remote.head
          log.line(project.branch ? `Branch "${project.branch}" not found: using the repository's default branch "${detected}" (branches: ${remote.branches.slice(0, 8).join(', ')})` : `No branch set: using the repository's default branch "${detected}"`, 'muted')
          project = await prisma.project.update({ where: { id: project.id }, data: { branch: detected } })
        }
      }
      log.line(`Cloning ${project.repository} (${project.branch})`)
      await run('git', ['clone', '--depth', '1', '--branch', project.branch, `https://github.com/${project.repository}.git`, '.'], {
        cwd: workDir,
        log,
        sandbox: { image: CLONE_IMAGE, workDir },
        env: cloneToken ? gitAuthEnv(cloneToken) : {},
      })
    }

    await removeSymlinks(workDir, log)

    // 2. Installer et construire, dans le dossier racine du projet
    const appDir = resolve(workDir, project.rootDirectory || '.')
    if (appDir !== workDir && !appDir.startsWith(workDir + sep)) throw new Error('root directory is outside the project')

    // Web service Docker : l'image est construite depuis le Dockerfile, les commandes d'installation et de build ne servent pas
    if (isDockerService(project)) return await deployDockerService(deployment, project, workDir, appDir, log, started)

    const cacheDir = ISOLATION === 'docker' ? await accountCacheDir(project.ownerId ?? `project-${project.id}`) : undefined
    const unlimited = isAdminOwner(project.ownerId)
    const installSandbox = { image: imageOf(project), workDir, cpus: unlimited ? 'unlimited' : INSTALL_CPUS, memory: unlimited ? 'unlimited' : BUILD_MEMORY, cacheDir }
    const buildSandbox = { image: imageOf(project), workDir, cpus: unlimited ? 'unlimited' : BUILD_CPUS, memory: unlimited ? 'unlimited' : BUILD_MEMORY, cacheDir }
    // Variables du projet : transmises aux commandes, jamais écrites dans les journaux
    const projectEnv = { ...runtimeEnvOf(project), ...projectEnvironment(project.envVars) }
    if (ISOLATION === 'docker') {
      await chownTree(workDir)
      log.line(unlimited ? 'Isolation: Docker (admin account — no memory/CPU cap)' : `Isolation: Docker (${BUILD_IMAGE}, ${BUILD_MEMORY} RAM, ${BUILD_CPUS} CPU for build, ${INSTALL_CPUS} for install)`, 'muted')
    } else {
      log.line('Isolation: none (commands run on the host)', 'muted')
    }

    // Avec un fichier de verrouillage : npm ci (rapide, reproductible), puis npm install, puis sans le lockfile
    // si celui-ci est cassé (ex. entrées sans version générées sous Windows)
    let installCommand = project.installCommand
    if (/^npm (install|i)\b/.test(installCommand) && (await stat(join(appDir, 'package-lock.json')).catch(() => null))) {
      installCommand = `${installCommand.replace(/^npm (install|i)\b/, 'npm ci')} || ${installCommand} || ${installCommand} --no-package-lock`
    }
    if (installCommand) {
      log.line(`$ ${installCommand}`)
      try {
        await run('sh', ['-c', installCommand], { cwd: appDir, log, sandbox: installSandbox, env: projectEnv })
      } catch (error) {
        // Un cache npm abîmé ne doit pas bloquer le build : nouvelle tentative sans cache
        if (!cacheDir) throw error
        log.line('Install failed with the account cache, retrying without it', 'muted')
        await run('sh', ['-c', installCommand], { cwd: appDir, log, sandbox: { ...installSandbox, cacheDir: undefined }, env: projectEnv })
      }
    }
    if (project.buildCommand) {
      log.line(`$ ${project.buildCommand}`)
      await run('sh', ['-c', project.buildCommand], { cwd: appDir, log, sandbox: buildSandbox, env: projectEnv })
    }
    await updateSteps(deployment.id, (steps) => setStep(setStep(steps, 'build', 'done', formatDuration(Date.now() - started)), 'test', 'done', '—'))

    // 3. Publier (sauf si l'administration a annulé ce build ou suspendu le projet entre-temps)
    if (cancelled.has(deployment.id)) throw new Error('cancelled by an administrator')
    const latest = await prisma.project.findUnique({ where: { id: project.id }, select: { status: true } })
    if (!latest || latest.status === 'suspended') throw new Error('the project was suspended or deleted during the build')
    await updateSteps(deployment.id, (steps) => setStep(steps, 'deploy', 'running'))

    // Web service : le code reste dans son dossier et tourne dans un conteneur sur un port dédié
    if (project.type === 'webservice') {
      const serviceBytes = await dirSize(appDir, ['node_modules', '.git'])
      const usedByOthers = await storageUsedByOthers(project.ownerId, project.id)
      if (usedByOthers + project.sourceBytes + serviceBytes > (await quotaFor(project.ownerId))) {
        throw new Error('storage limit reached for this account')
      }
      const port = await allocateServicePort(project.id, project.port)
      await scanProject(project, appDir, 'service', log)
      const localUrl = await startService(project, appDir, port, log)
      // L'URL enregistrée est l'adresse publique quand la route est en place, sinon l'adresse locale
      const routed = await routeService(project.name, port, log)
      const url = routed ? `https://${project.name}.${SITE_DOMAIN}` : localUrl
      const duration = formatDuration(Date.now() - started)
      await updateSteps(deployment.id, (steps) => setStep(setStep(steps, 'deploy', 'done', duration), 'live', 'done', duration))
      await prisma.deployment.update({
        where: { id: deployment.id },
        data: { status: 'deployed', url, buildDir: appDir, duration, deployedAt: deployedLabel() },
      })
      await markProject(project.id, { status: 'live', url, port, outputBytes: serviceBytes })
      await pruneReleases(project, log)
      await notify(prisma, project.ownerId, 'build.succeeded', { project: project.name, projectId: project.id, url, duration, commit: deployment.commit })
      return
    }
    const outDir = resolve(appDir, project.outputDirectory || '.')
    if (outDir !== workDir && !outDir.startsWith(workDir + sep)) throw new Error('output directory is outside the project')
    if (!(await stat(outDir).catch(() => null))?.isDirectory()) {
      throw new Error(`output directory "${project.outputDirectory}" not found`)
    }

    // Seuls les sites statiques sont acceptés : un serveur Node n'est pas exécuté sur le serveur
    if ((await stat(join(outDir, 'server', 'index.mjs')).catch(() => null))) {
      throw new Error('server output is not supported: build a static site (e.g. nuxt generate, next export)')
    }

    // Quota du compte : ce site ne doit pas dépasser l'espace restant
    const outputBytes = await dirSize(outDir)
    const used = await storageUsedByOthers(project.ownerId, project.id)
    const quota = await quotaFor(project.ownerId)
    if (used + project.sourceBytes + outputBytes > quota) {
      const mb = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`
      throw new Error(
        `storage limit reached: the site is ${mb(outputBytes)} and the account has ` +
          `${mb(Math.max(0, quota - used - project.sourceBytes))} left`,
      )
    }

    // Copie conservée du site publié : elle sert à le republier (redémarrage du worker, retour arrière) ; le dossier de build n'est plus utile
    const release = await snapshotRelease(project.id, deployment.id, outDir)
    const url = await publishStatic(deployment.id, release, log, project.name)
    log.line(`Live at ${url}`, 'success')
    await prisma.project.update({ where: { id: project.id }, data: { outputBytes } })
    await captureThumbnail(project.id, url, log)
    await scanProject(project, release, 'site', log)

    // 4. Terminé
    const duration = formatDuration(Date.now() - started)
    await updateSteps(deployment.id, (steps) => setStep(setStep(steps, 'deploy', 'done', duration), 'live', 'done', duration))
    await prisma.deployment.update({
      where: { id: deployment.id },
      data: { status: 'deployed', url, buildDir: release, duration, deployedAt: deployedLabel() },
    })
    await markProject(project.id, { status: 'live', url })
    await rm(workDir, { recursive: true, force: true }).catch(() => {})
    await pruneReleases(project, log)
    await notify(prisma, project.ownerId, 'build.succeeded', { project: project.name, projectId: project.id, url, duration, commit: deployment.commit })
  } catch (error) {
    log.line(`Build failed: ${error.message}`, 'default')
    const hint = buildHint(error.message, log.recent)
    if (hint) log.line(`Hint: ${hint}`, 'muted')
    await updateSteps(deployment.id, (steps) =>
      steps.map((step) => (step.status === 'running' ? { ...step, status: 'failed' } : step)),
    )
    await prisma.deployment.update({
      where: { id: deployment.id },
      data: { status: 'failed', duration: formatDuration(Date.now() - started), deployedAt: deployedLabel() },
    })
    if (deployment.projectId) await markProject(deployment.projectId, { status: 'attention' }).catch(() => {})
    // Le dossier de build d'un échec ne sert plus (le journal est en base) ; une version qui tournait est relancée si le déploiement l'a arrêtée
    if (workDir) await rm(workDir, { recursive: true, force: true }).catch(() => {})
    if (project?.type === 'webservice') await recoverPreviousService(project, deployment.id, log).catch(() => {})
    await notify(prisma, project?.ownerId, 'build.failed', { project: project?.name ?? deployment.name, projectId: project?.id, reason: error.message, commit: deployment.commit })
  } finally {
    await log.close()
  }
}

// Web service Docker : construit l'image, puis remplace le conteneur en marche. Le dossier du code n'est plus utile une fois l'image construite.
async function deployDockerService(deployment, project, workDir, appDir, log, started) {
  await scanProject(project, appDir, 'service', log)
  const tag = await buildDockerImage(project, deployment.id, appDir, log)
  await rm(workDir, { recursive: true, force: true }).catch(() => {})
  await updateSteps(deployment.id, (steps) => setStep(setStep(steps, 'build', 'done', formatDuration(Date.now() - started)), 'test', 'done', '—'))

  // Publier, sauf si l'administration a annulé ce build ou suspendu le projet entre-temps
  const abandon = async (message) => {
    await docker(['rmi', '-f', tag])
    throw new Error(message)
  }
  if (cancelled.has(deployment.id)) await abandon('cancelled by an administrator')
  const latest = await prisma.project.findUnique({ where: { id: project.id }, select: { status: true } })
  if (!latest || latest.status === 'suspended') await abandon('the project was suspended or deleted during the build')
  await updateSteps(deployment.id, (steps) => setStep(steps, 'deploy', 'running'))

  // Stockage : le code envoyé et le dossier /data du service comptent ; l'image n'y compte pas (elle a sa propre limite de taille)
  const stored = await dataBytes(join(SERVICE_DATA_DIR, project.id))
  const usedByOthers = await storageUsedByOthers(project.ownerId, project.id)
  const quota = await quotaFor(project.ownerId)
  if (usedByOthers + project.sourceBytes > quota) await abandon('storage limit reached for this account')
  if (usedByOthers + project.sourceBytes + stored > quota) {
    log.line(`The /data folder of this service uses ${(stored / 1048576).toFixed(1)} MB and the account is over its storage limit: the service is stopped if /data keeps growing.`, 'muted')
  }

  const port = await allocateServicePort(project.id, project.port)
  const release = `${IMAGE_RELEASE}${tag}`
  const localUrl = await startService(project, release, port, log)
  const routed = await routeService(project.name, port, log)
  const url = routed ? `https://${project.name}.${SITE_DOMAIN}` : localUrl
  const duration = formatDuration(Date.now() - started)
  await updateSteps(deployment.id, (steps) => setStep(setStep(steps, 'deploy', 'done', duration), 'live', 'done', duration))
  await prisma.deployment.update({
    where: { id: deployment.id },
    data: { status: 'deployed', url, buildDir: release, duration, deployedAt: deployedLabel() },
  })
  await markProject(project.id, { status: 'live', url, port, outputBytes: stored })
  await pruneReleases(project, log)
  await notify(prisma, project.ownerId, 'build.succeeded', { project: project.name, projectId: project.id, url, duration, commit: deployment.commit })
}

// Un web service dont le nouveau déploiement échoue peut avoir perdu son conteneur : on relance la dernière version qui fonctionnait
async function recoverPreviousService(project, failedId, log) {
  if (!project.port || (await serviceRunning(project.id))) return
  const previous = await prisma.deployment.findFirst({ where: { projectId: project.id, status: 'deployed', id: { not: failedId } }, orderBy: { createdAt: 'desc' } })
  const dir = previous?.buildDir
  if (!dir || !(await releaseAvailable(dir))) return
  const latest = await prisma.project.findUnique({ where: { id: project.id } })
  if (!latest || latest.status === 'suspended') return
  await startService(latest, dir, latest.port, log)
  await routeService(latest.name, latest.port, log)
  log.line('The previous version was started again and is serving your users.', 'success')
  await markProject(project.id, { status: 'live', url: previous.url || latest.url })
}

// Retour arrière : republie une version déjà construite du projet (site : sa copie publiée ; service : son dossier de build)
async function rollback(deployment, project, log, started, targetId) {
  const target = await prisma.deployment.findUnique({ where: { id: targetId } })
  if (!target || target.projectId !== project.id || target.status !== 'deployed') throw new Error('the version to restore does not exist any more')
  const dir = target.buildDir || buildDirFromLogs(target.logs)
  if (!dir || !(await releaseAvailable(dir))) throw new Error(releaseImage(dir) ? 'the image of that version was removed to free space' : 'the files of that version were removed to free space')
  log.line(`Restoring the version deployed on ${target.deployedAt}${target.commit ? ` (commit ${target.commit})` : ''}`)
  log.line('No build needed: the files are already built.', 'muted')
  await updateSteps(deployment.id, (steps) => setStep(setStep(steps, 'build', 'done', '—'), 'test', 'done', '—'))

  const latest = await prisma.project.findUnique({ where: { id: project.id }, select: { status: true } })
  if (!latest || latest.status === 'suspended') throw new Error('the project was suspended or deleted')
  await updateSteps(deployment.id, (steps) => setStep(steps, 'deploy', 'running'))

  let url
  let extra = {}
  if (project.type === 'webservice') {
    const port = await allocateServicePort(project.id, project.port)
    const localUrl = await startService(project, dir, port, log)
    const routed = await routeService(project.name, port, log)
    url = routed ? `https://${project.name}.${SITE_DOMAIN}` : localUrl
    extra = { port }
  } else {
    url = await publishStatic(deployment.id, dir, log, project.name)
    log.line(`Live at ${url}`, 'success')
    extra = { outputBytes: await dirSize(dir) }
    await captureThumbnail(project.id, url, log)
  }
  const duration = formatDuration(Date.now() - started)
  await updateSteps(deployment.id, (steps) => setStep(setStep(steps, 'deploy', 'done', duration), 'live', 'done', duration))
  await prisma.deployment.update({ where: { id: deployment.id }, data: { status: 'deployed', url, buildDir: dir, duration, deployedAt: deployedLabel() } })
  await markProject(project.id, { status: 'live', url, ...extra })
  await pruneReleases(project, log)
  await notify(prisma, project.ownerId, 'build.succeeded', { project: project.name, projectId: project.id, url, duration, commit: target.commit, rollback: true })
}

// Les déploiements créés avant buildDir n'ont que leur journal : on retrouve le dossier dans les logs
function buildDirFromLogs(logsJson) {
  const prefix = 'Serving static files from '
  const entry = JSON.parse(logsJson || '[]').find((item) => item.message.startsWith(prefix))
  return entry?.message.slice(prefix.length).replace(/ on port \d+$/, '') || ''
}

// Au démarrage : republie les sites déjà déployés depuis leur dossier de build, sans reconstruire
async function restoreDeployments() {
  const rows = await prisma.deployment.findMany({ where: { status: 'deployed' }, orderBy: { createdAt: 'desc' } })
  const restoredProjects = new Set()

  for (const row of rows) {
    // Un redéploiement remplace le précédent : on ne republie que le plus récent de chaque projet
    if (row.projectId) {
      if (restoredProjects.has(row.projectId)) continue
      restoredProjects.add(row.projectId)
    }

    const dir = row.buildDir || buildDirFromLogs(row.logs)
    // Un projet suspendu par l'administration reste hors ligne : reconcileSuspended écrit sa page d'information
    const owner = row.projectId ? await prisma.project.findUnique({ where: { id: row.projectId }, select: { status: true, suspendedAt: true } }) : null
    if (owner?.status === 'suspended') continue
    const log = new BuildLog(row.id)

    try {
      if (!(await releaseAvailable(dir))) throw new Error(releaseImage(dir) ? 'the image is gone' : 'build output is gone')

      const project = row.projectId ? await prisma.project.findUnique({ where: { id: row.projectId } }) : null
      const url =
        project?.type === 'webservice'
          // L'adresse enregistrée est l'adresse publique (celle qu'affiche la console et que vérifie la surveillance),
          // pas l'adresse interne du conteneur
          ? await startService(project, dir, project.port, log).then(async (serviceUrl) => ((await routeService(project.name, project.port, log)) ? `https://${project.name}.${SITE_DOMAIN}` : serviceUrl))
          : await publishStatic(row.id, dir, log, row.name)
      log.line(`Restored after worker restart at ${url}`, 'success')

      await prisma.deployment.update({ where: { id: row.id }, data: { url, buildDir: dir } })
      if (row.projectId) await prisma.project.update({ where: { id: row.projectId }, data: { url, status: 'live' } })
      console.log(`Restored ${row.name} at ${url}`)
    } catch (error) {
      log.line(`Could not restore the site: ${error.message}. Redeploy to publish it again.`, 'default')
      await prisma.deployment.update({ where: { id: row.id }, data: { status: 'failed' } })
      if (row.projectId) await prisma.project.update({ where: { id: row.projectId }, data: { status: 'attention' } })
      console.warn(`Could not restore ${row.name}: ${error.message}`)
    } finally {
      await log.close()
    }
  }
}

// Arrête les sites dont le déploiement a été supprimé (ex. projet supprimé depuis l'API)
async function reconcileRunning() {
  for (const [deploymentId, { stop, dir, cleanup }] of [...running.entries()]) {
    const exists = await prisma.deployment.findUnique({ where: { id: deploymentId }, select: { id: true } })
    if (exists) continue

    await stop()
    if (cleanup) await cleanup()
    running.delete(deploymentId)
    // Un retour arrière partage le dossier de la version restaurée : on ne le supprime que si plus aucun déploiement ne l'utilise
    if (!(await prisma.deployment.count({ where: { buildDir: dir } }))) await rm(dir, { recursive: true, force: true })
    console.log(`[${clock()}] Stopped site for deleted deployment ${deploymentId}`)
  }
}

// Builds en cours : identifiant du déploiement -> compte propriétaire (ou projet, si anonyme)
const activeBuilds = new Map()

// Prend les builds en attente tant qu'il reste de la place, dans les limites par serveur et par compte
async function startBuilds() {
  if (activeBuilds.size >= MAX_CONCURRENT_BUILDS) return
  if (await buildsPaused()) return

  const candidates = await prisma.deployment.findMany({
    where: { status: 'building', claimedAt: null, ...(ONLY_DEPLOYMENT ? { id: ONLY_DEPLOYMENT } : {}) },
    orderBy: { createdAt: 'asc' },
    take: 50,
  })
  if (!candidates.length) return

  const projects = await prisma.project.findMany({
    where: { id: { in: candidates.map((row) => row.projectId).filter(Boolean) } },
    select: { id: true, ownerId: true, status: true, suspendedAt: true },
  })
  const ownerOf = new Map(projects.map((project) => [project.id, project.ownerId ?? `project:${project.id}`]))
  const suspendedProjects = new Set(projects.filter((project) => project.status === 'suspended').map((project) => project.id))
  const accounts = await prisma.account.findMany({ where: { userId: { in: projects.map((project) => project.ownerId).filter(Boolean) } }, select: { userId: true, maxBuilds: true } })
  const buildCap = (owner) => (isAdminOwner(owner) ? Infinity : accounts.find((account) => account.userId === owner)?.maxBuilds ?? MAX_BUILDS_PER_USER)

  for (const deployment of candidates) {
    if (activeBuilds.size >= MAX_CONCURRENT_BUILDS) break

    // Projet suspendu : ce déploiement ne sera pas construit
    if (suspendedProjects.has(deployment.projectId)) {
      await prisma.deployment.updateMany({ where: { id: deployment.id, claimedAt: null }, data: { status: 'failed' } })
      continue
    }
    // Deux builds du même projet ne tournent pas en même temps (ils publieraient au même endroit)
    if (deployment.projectId && [...buildMeta.values()].some((meta) => meta.projectId === deployment.projectId)) continue
    const owner = ownerOf.get(deployment.projectId) ?? `deployment:${deployment.id}`
    const ownerBuilds = [...activeBuilds.values()].filter((value) => value === owner).length
    if (ownerBuilds >= buildCap(owner)) continue

    // Verrou atomique : seul le worker qui fait passer claimedAt de vide à rempli obtient ce build
    const claim = await prisma.deployment.updateMany({
      where: { id: deployment.id, claimedAt: null },
      data: { claimedAt: new Date() },
    })
    if (claim.count !== 1) continue

    activeBuilds.set(deployment.id, owner)
    buildMeta.set(deployment.id, { name: deployment.name, projectId: deployment.projectId, ownerId: owner.startsWith('project:') || owner.startsWith('deployment:') ? null : owner, startedAt: new Date().toISOString() })
    console.log(`[${clock()}] Building ${deployment.name} (${deployment.id})`)
    build(deployment)
      .catch((error) => console.error(`[${clock()}] Build crashed for ${deployment.name}:`, error))
      .finally(() => {
        activeBuilds.delete(deployment.id)
        buildMeta.delete(deployment.id)
        cancelled.delete(deployment.id)
        runsByDeployment.delete(deployment.id)
        console.log(`[${clock()}] Finished ${deployment.name}`)
      })
  }
}

// Mode test (WORKER_ONLY_DEPLOYMENT_ID) : construit ce déploiement, affiche son résultat et s'arrête
async function buildOnly(id) {
  await mkdir(BUILDS_DIR, { recursive: true })
  await mkdir(SITES_DIR, { recursive: true })
  await mkdir(RELEASES_DIR, { recursive: true })
  await mkdir(SERVICE_DATA_DIR, { recursive: true })
  const deployment = await prisma.deployment.findUnique({ where: { id } })
  if (!deployment) throw new Error(`deployment ${id} not found`)
  await prisma.deployment.update({ where: { id }, data: { claimedAt: new Date(), status: 'building' } })
  console.log(`[${clock()}] Building only ${deployment.name} (${id})`)
  await build(deployment)
  const done = await prisma.deployment.findUnique({ where: { id }, select: { status: true, url: true, logs: true } })
  for (const line of JSON.parse(done.logs)) console.log(`  ${line.time} ${line.message}`)
  console.log(`[${clock()}] Result: ${done.status}${done.url ? ` at ${done.url}` : ''}`)
  await prisma.$disconnect()
  process.exit(done.status === 'deployed' ? 0 : 1)
}

// Capture les projets déjà en ligne qui n'ont pas encore d'image, puis s'arrête (node worker/build-worker.mjs --thumbnails)
async function backfillThumbnails() {
  const projects = await prisma.project.findMany({
    where: { status: 'live', thumbnailAt: null },
    select: { id: true, name: true },
  })
  console.log(`Capturing ${projects.length} live site(s) without an image`)
  const log = { line: (message) => console.log(`  ${message}`) }
  for (const project of projects) {
    console.log(`[${clock()}] ${project.name}`)
    await captureThumbnail(project.id, `https://${project.name}.${SITE_DOMAIN}`, log)
  }
  await prisma.$disconnect()
}

// ───────────── administration ─────────────
// L'application ne parle pas au worker : elle écrit en base (réglages, ordres, suspensions) et le worker les lit à chaque tour.

async function buildsPaused() {
  const row = await prisma.platformSetting.findUnique({ where: { key: 'controls' } }).catch(() => null)
  try { return JSON.parse(row?.value ?? '{}').buildsPaused === true } catch { return false }
}

// Photo de l'état du worker, lue par la page Système de l'administration (une ligne, remplacée toutes les 5 secondes)
async function publishSnapshot() {
  const data = JSON.stringify({
    startedAt,
    maxBuilds: MAX_CONCURRENT_BUILDS,
    maxBuildsPerUser: MAX_BUILDS_PER_USER,
    paused: await buildsPaused(),
    domains: domains.status(),
    activeBuilds: [...activeBuilds.keys()].map((deploymentId) => ({ deploymentId, ...buildMeta.get(deploymentId) })),
  })
  await prisma.runtimeSnapshot.upsert({ where: { key: 'worker' }, create: { key: 'worker', data }, update: { data, updatedAt: new Date() } })
}

// Ordres de l'administration : annuler un build en cours
async function processCommands() {
  const commands = await prisma.controlCommand.findMany({ where: { target: 'worker', doneAt: null }, orderBy: { createdAt: 'asc' }, take: 10 })
  for (const command of commands) {
    let ok = false
    let result = ''
    try {
      const args = JSON.parse(command.args || '{}')
      if (command.action === 'cancel-build') {
        const id = String(args.deploymentId ?? '')
        if (!activeBuilds.has(id)) {
          result = 'This build is not running on the worker (it may have just finished).'
        } else {
          cancelled.add(id)
          for (const handle of runsByDeployment.get(id) ?? []) handle.kill()
          ok = true
          result = 'cancelling the build'
          console.log(`[${clock()}] Build ${id} cancelled by an administrator`)
        }
      } else {
        result = `unknown command "${command.action}"`
      }
    } catch (error) {
      result = error.message
    }
    await prisma.controlCommand.update({ where: { id: command.id }, data: { doneAt: new Date(), ok, result: result.slice(0, 300) } })
  }
}

const SUSPENDED_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Suspended</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#08080a;color:#f2f2f2;font:16px/1.5 system-ui,sans-serif}main{max-width:420px;padding:24px;text-align:center}h1{font-size:20px;margin:0 0 8px}p{color:#8b8b93;margin:0}</style></head><body><main><h1>This site is suspended</h1><p>It was taken offline by the platform administration.</p></main></body></html>`
const SUSPENDED_MARKER = '.deplay-suspended'

// Projets suspendus : conteneur arrêté, route retirée, dossier du site remplacé par une page d'information (les fichiers du projet restent intacts)
async function enforceSuspended() {
  const projects = await prisma.project.findMany({ where: { status: 'suspended', suspendedAt: { not: null } } })
  for (const project of projects) {
    if (project.type !== 'website' && project.type !== 'webservice') continue
    if (project.type === 'webservice') {
      if (await serviceRunning(project.id)) {
        await docker(['rm', '-f', serviceName(project.id)])
        console.log(`[${clock()}] Stopped ${project.name} (suspended)`)
      }
      if ((await readRoutes()).includes(project.name)) await unrouteService(project.name)
    }
    const target = join(SITES_DIR, project.name)
    if (!(await stat(join(target, SUSPENDED_MARKER)).catch(() => null))) {
      await rm(target, { recursive: true, force: true })
      await mkdir(target, { recursive: true })
      await writeFile(join(target, 'index.html'), SUSPENDED_PAGE)
      await writeFile(join(target, SUSPENDED_MARKER), new Date().toISOString())
      await run('chmod', ['-R', 'u+rwX,go+rX', target], { cwd: SITES_DIR, log: { line: () => {} } }).catch(() => {})
      console.log(`[${clock()}] ${project.name} is offline (suspended)`)
    }
  }
}

// Suspension levée (status « suspended » sans date) : le projet est remis en ligne depuis son dernier déploiement
async function resumeSuspended() {
  const projects = await prisma.project.findMany({ where: { status: 'suspended', suspendedAt: null } })
  for (const project of projects) {
    if (project.type !== 'website' && project.type !== 'webservice') {
      await prisma.project.updateMany({ where: { id: project.id, status: 'suspended', suspendedAt: null }, data: { status: 'live' } })
      continue
    }
    const row = await prisma.deployment.findFirst({ where: { projectId: project.id, status: 'deployed' }, orderBy: { createdAt: 'desc' } })
    const dir = row ? row.buildDir || buildDirFromLogs(row.logs) : ''
    const present = await releaseAvailable(dir)
    if (!row || !present) {
      await prisma.project.updateMany({ where: { id: project.id, status: 'suspended', suspendedAt: null }, data: { status: 'attention' } })
      console.warn(`[${clock()}] Cannot resume ${project.name}: no build output left. Redeploy it.`)
      continue
    }
    const log = new BuildLog(row.id)
    try {
      const url = project.type === 'webservice'
        ? await startService(project, dir, project.port, log).then(async (serviceUrl) => ((await routeService(project.name, project.port, log)) ? `https://${project.name}.${SITE_DOMAIN}` : serviceUrl))
        : await publishStatic(row.id, dir, log, row.name)
      log.line('Back online after a suspension', 'success')
      await prisma.deployment.update({ where: { id: row.id }, data: { url, buildDir: dir } })
      await prisma.project.updateMany({ where: { id: project.id, status: 'suspended', suspendedAt: null }, data: { status: 'live', url } })
      console.log(`[${clock()}] Resumed ${project.name} at ${url}`)
    } catch (error) {
      log.line(`Could not resume: ${error.message}. Redeploy to publish it again.`, 'default')
      await prisma.project.updateMany({ where: { id: project.id, status: 'suspended', suspendedAt: null }, data: { status: 'attention' } })
      console.warn(`[${clock()}] Could not resume ${project.name}: ${error.message}`)
    } finally {
      await log.close()
    }
  }
}

// ───────────── versions conservées ─────────────

// Supprime les copies de versions dont le projet ou le déploiement n'existe plus
async function cleanupOrphanReleases() {
  for (const entry of await readdir(RELEASES_DIR, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory()) continue
    const projectDir = join(RELEASES_DIR, entry.name)
    if (!(await prisma.project.findUnique({ where: { id: entry.name }, select: { id: true } }))) {
      await rm(projectDir, { recursive: true, force: true })
      console.log(`[${clock()}] Removed versions of deleted project ${entry.name}`)
      continue
    }
    for (const release of await readdir(projectDir, { withFileTypes: true }).catch(() => [])) {
      if (!release.isDirectory()) continue
      const dir = join(projectDir, release.name)
      // Un déploiement tout juste créé n'a pas encore de buildDir : on laisse une heure de marge
      const age = Date.now() - ((await stat(dir).catch(() => null))?.mtimeMs ?? Date.now())
      if (age < 60 * 60_000) continue
      if (!(await prisma.deployment.count({ where: { buildDir: dir } }))) {
        await rm(dir, { recursive: true, force: true })
        console.log(`[${clock()}] Removed unused version ${entry.name}/${release.name}`)
      }
    }
  }
}

// ───────────── tâches planifiées ─────────────
// Chaque tâche appelle un chemin du web service sur 127.0.0.1 (jamais ailleurs). Le service reconnaît l'appel à l'en-tête
// x-deplay-cron-secret (variable d'environnement DEPLAY_CRON_SECRET).

const cronRunning = new Set()
const CRON_KEEP_RUNS = 30

function callService({ port, method, path, headers, timeoutMs }) {
  return new Promise((done, fail) => {
    const started = Date.now()
    const request = httpRequest({ host: '127.0.0.1', port, method, path, headers, timeout: timeoutMs }, (response) => {
      let snippet = ''
      response.setEncoding('utf8')
      response.on('data', (chunk) => {
        if (snippet.length < 300) snippet += chunk
        if (snippet.length >= 300) response.destroy()
      })
      const finish = () => done({ status: response.statusCode, snippet: snippet.slice(0, 300).replace(/\s+/g, ' ').trim(), ms: Date.now() - started })
      response.on('end', finish)
      response.on('close', finish)
    })
    request.on('timeout', () => request.destroy(new Error(`no answer after ${timeoutMs / 1000} s`)))
    request.on('error', (error) => fail(error))
    request.end()
  })
}

async function recordCronRun(job, data) {
  await prisma.cronRun.create({ data: { jobId: job.id, ...data } })
  const stale = await prisma.cronRun.findMany({ where: { jobId: job.id }, orderBy: { startedAt: 'desc' }, skip: CRON_KEEP_RUNS, select: { id: true } })
  if (stale.length) await prisma.cronRun.deleteMany({ where: { id: { in: stale.map((row) => row.id) } } })
}

async function executeCron(job, manual) {
  const trigger = manual ? 'manual' : 'schedule'
  const project = await prisma.project.findUnique({ where: { id: job.projectId } })
  const account = project?.ownerId ? await prisma.account.findUnique({ where: { userId: project.ownerId }, select: { suspendedAt: true } }) : null
  let skip = ''
  if (!project || project.type !== 'webservice') skip = 'the project is not a web service'
  else if (account?.suspendedAt) skip = 'the account is suspended'
  else if (project.status !== 'live' || !project.port) skip = 'the service is not live'
  else if (!(await serviceRunning(project.id))) skip = 'the service is not running'
  if (skip) {
    await recordCronRun(job, { status: 'skipped', detail: skip, trigger })
    await prisma.cronJob.update({ where: { id: job.id }, data: { lastRunAt: new Date(), lastStatus: 'skipped', lastCode: null } })
    return
  }

  const headers = { 'user-agent': 'Deplay-Cron/1', 'x-deplay-cron-job': job.name.replace(/[^\x20-\x7e]/g, '?').slice(0, 80), 'content-length': '0' }
  if (project.cronSecret) headers['x-deplay-cron-secret'] = openSecret(project.cronSecret)
  const startedAt = new Date()
  let status = 'failed'
  let httpStatus = null
  let detail = ''
  let ms = 0
  try {
    const result = await callService({ port: project.port, method: job.method, path: job.path, headers, timeoutMs: Math.min(300, Math.max(1, job.timeoutSec)) * 1000 })
    httpStatus = result.status
    ms = result.ms
    detail = result.snippet
    status = result.status >= 200 && result.status < 400 ? 'ok' : 'failed'
    if (status === 'failed') detail = `HTTP ${result.status}${detail ? `: ${detail}` : ''}`.slice(0, 300)
  } catch (error) {
    ms = Date.now() - startedAt.getTime()
    detail = String(error.message).slice(0, 300)
  }
  await recordCronRun(job, { startedAt, durationMs: ms, status, httpStatus, detail, trigger })
  const failures = status === 'ok' ? 0 : job.failures + 1
  await prisma.cronJob.update({ where: { id: job.id }, data: { lastRunAt: startedAt, lastStatus: status, lastCode: httpStatus, failures } })
  console.log(`[${clock()}] Task ${project.name}/${job.name}: ${status}${httpStatus ? ` (HTTP ${httpStatus})` : ''} in ${ms} ms`)
  if (status === 'failed' && failures === 1 && !manual) {
    await notify(prisma, project.ownerId, 'cron.failed', { project: project.name, projectId: project.id, job: job.name, schedule: job.schedule, reason: detail })
  }
}

async function runCronJobs() {
  const now = new Date()
  const due = await prisma.cronJob.findMany({ where: { enabled: true, OR: [{ nextRunAt: { lte: now } }, { runRequested: true }] }, orderBy: { nextRunAt: 'asc' }, take: 20 })
  for (const job of due) {
    if (cronRunning.has(job.id)) continue
    const manual = job.runRequested
    let next = null
    try { next = nextRun(job.schedule, now) } catch { /* expression devenue invalide : la tâche ne reprogramme plus */ }
    // Une demande manuelle ne décale pas la prochaine exécution prévue
    const keepPlanned = manual && job.nextRunAt && job.nextRunAt > now
    const claim = await prisma.cronJob.updateMany({
      where: { id: job.id, enabled: true, runRequested: job.runRequested, nextRunAt: job.nextRunAt },
      data: { nextRunAt: keepPlanned ? job.nextRunAt : next, runRequested: false },
    })
    if (claim.count !== 1) continue
    cronRunning.add(job.id)
    executeCron(job, manual)
      .catch((error) => console.warn(`[${clock()}] task ${job.name} crashed: ${error.message}`))
      .finally(() => cronRunning.delete(job.id))
  }
}

// Analyse de sécurité du contenu d'un projet (hameçonnage, mineurs, exécutables…) : le résultat va dans la page Threats de l'administration.
// Elle ne bloque jamais un déploiement : ce sont des heuristiques, l'administrateur décide.
async function scanProject(project, dir, mode, log) {
  try {
    const result = await scanDirectory(dir, { mode })
    const rules = await loadIgnoreRules(prisma)
    // Un projet qui n'a plus rien de suspect voit ses anciens constats de contenu résolus
    const kinds = new Set(result.findings.map((finding) => `content.${finding.rule}`))
    await prisma.securityEvent.updateMany({
      where: { source: 'content', subject: project.name, status: { in: ['open', 'acknowledged'] }, fingerprint: { endsWith: `:${project.id}:${mode}` }, kind: { notIn: [...kinds] } },
      data: { status: 'resolved', handledBy: 'automatic: no longer detected', handledAt: new Date() },
    })
    for (const event of toSecurityEvents(project, result, { mode })) {
      const recorded = await recordEvent(prisma, { ...event, count: 1 }, { rules })
      if (recorded?.notify) await alertEvent(prisma, recorded.row)
    }
    if (result.findings.length && log) log.line(`Security scan: ${result.findings.length} point${result.findings.length > 1 ? 's' : ''} flagged for review`, 'muted')
    return result
  } catch (error) {
    console.warn(`[${clock()}] security scan of ${project.name} failed: ${error.message}`)
    return null
  }
}

// Passage régulier sur tous les sites publiés (chaque nuit, et à la demande de l'administrateur depuis la page Threats)
let lastScanAt = Date.now() - 23 * 3_600_000 + 10 * 60_000
async function securityScans() {
  let requested = false
  try {
    const row = await prisma.platformSetting.findUnique({ where: { key: 'security.scanRequest' } })
    const at = row ? Date.parse(JSON.parse(row.value).at) : 0
    requested = at > lastScanAt
  } catch { /* pas de demande */ }
  if (!requested && Date.now() - lastScanAt < 24 * 3_600_000) return
  lastScanAt = Date.now()
  const projects = await prisma.project.findMany({ where: { type: 'website', status: 'live' }, select: { id: true, name: true, ownerId: true } })
  let flagged = 0
  for (const project of projects) {
    const result = await scanProject(project, join(SITES_DIR, project.name), 'site', null)
    flagged += result?.findings.length ?? 0
  }
  const value = JSON.stringify({ at: new Date().toISOString(), projects: projects.length, flagged })
  await prisma.platformSetting.upsert({ where: { key: 'security.lastScan' }, create: { key: 'security.lastScan', value, updatedBy: 'worker' }, update: { value, updatedBy: 'worker' } })
  console.log(`[${clock()}] security scan: ${projects.length} sites, ${flagged} flagged`)
}

async function main() {
  if (process.argv.includes('--thumbnails')) return backfillThumbnails()
  if (ONLY_DEPLOYMENT) return buildOnly(ONLY_DEPLOYMENT)
  await mkdir(BUILDS_DIR, { recursive: true })
  await mkdir(SITES_DIR, { recursive: true })
  await mkdir(RELEASES_DIR, { recursive: true })
  await mkdir(SERVICE_DATA_DIR, { recursive: true })
  console.log(`Build worker started. Storage: ${STORAGE_DIR} · Builds: ${BUILDS_DIR} · Sites: ${SITES_DIR}`)
  console.log(`Limits: ${MAX_CONCURRENT_BUILDS} builds at once, ${MAX_BUILDS_PER_USER} per account`)

  // Un build interrompu par un arrêt du worker est remis en file : il repart du clone
  await prisma.deployment.updateMany({
    where: { status: 'building', claimedAt: { not: null } },
    data: { claimedAt: null },
  })
  await restoreDeployments()

  let lastWatchdog = 0
  let lastSnapshot = 0
  let lastSuspension = 0
  let lastReleases = 0
  let lastDockerCheck = 0
  for (;;) {
    await processCommands().catch((error) => console.warn(`[${clock()}] commands failed: ${error.message}`))
    if (Date.now() - lastSnapshot > 5000) {
      lastSnapshot = Date.now()
      await publishSnapshot().catch((error) => console.warn(`[${clock()}] snapshot failed: ${error.message}`))
    }
    if (Date.now() - lastSuspension > 10000) {
      lastSuspension = Date.now()
      await resumeSuspended().catch((error) => console.warn(`[${clock()}] resume failed: ${error.message}`))
      await enforceSuspended().catch((error) => console.warn(`[${clock()}] suspension failed: ${error.message}`))
    }
    await domains.tick().catch((error) => console.warn(`[${clock()}] domains failed: ${error.message}`))
    await runCronJobs().catch((error) => console.warn(`[${clock()}] tasks failed: ${error.message}`))
    await reconcileRunning()
    if (Date.now() - lastReleases > 5 * 60_000) {
      lastReleases = Date.now()
      await cleanupOrphanReleases().catch((error) => console.warn(`[${clock()}] release cleanup failed: ${error.message}`))
    }
    await cleanupOrphanSites().catch((error) => console.warn(`[${clock()}] site cleanup failed: ${error.message}`))
    await securityScans().catch((error) => console.warn(`[${clock()}] security scan failed: ${error.message}`))
    await cleanupOrphanServices().catch((error) => console.warn(`[${clock()}] service cleanup failed: ${error.message}`))
    await databases.tick().catch((error) => console.warn(`[${clock()}] databases failed: ${error.message}`))
    if (await restartLinkedServices().catch(() => false)) lastWatchdog = 0
    if (Date.now() - lastWatchdog > 30000) {
      lastWatchdog = Date.now()
      await keepServicesRunning().catch((error) => console.warn(`[${clock()}] watchdog failed: ${error.message}`))
    }
    if (Date.now() - lastDockerCheck > 5 * 60_000) {
      lastDockerCheck = Date.now()
      await enforceDockerLimits().catch((error) => console.warn(`[${clock()}] docker limits failed: ${error.message}`))
      await cleanupOrphanDockerData().catch((error) => console.warn(`[${clock()}] docker cleanup failed: ${error.message}`))
    }
    await startBuilds().catch((error) => console.error(`[${clock()}] queue error: ${error.message}`))
    await sleep(POLL_MS)
  }
}

async function shutdown() {
  for (const { stop } of running.values()) await stop()
  await prisma.$disconnect()
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

main().catch(async (error) => {
  console.error(error)
  await shutdown()
})
