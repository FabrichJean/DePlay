// Serveur de shell.
// Ouvre un terminal dans un conteneur jetable : l'image du projet, son dossier de travail permanent monté en /work,
// et un dossier personnel permanent par compte (npm, git, historique) monté en /home/dev.
// Le navigateur se connecte en WebSocket avec un billet à usage unique, créé par l'application (POST /api/projects/:id/shell)
// et stocké en base : l'application et ce serveur ne se parlent que par la base, comme avec le worker de build.
// Lancer avec : npm run shell
//
// Isolation : SHELL_ISOLATION=docker (défaut) ouvre un conteneur aux mêmes réglages de sécurité que les builds.
// SHELL_ISOLATION=none ouvre un bash sur cette machine : développement local uniquement, refusé en production.
import { PrismaClient } from '@prisma/client'
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { chmod, cp, mkdir, readdir, readFile, rename, rm, stat, unlink, utimes, writeFile } from 'node:fs/promises'
import { createServer, request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { WebSocketServer } from 'ws'
import { createPreview } from './shell-preview.mjs'
import { readEnvVars } from './secrets.mjs'
import { containerEnvSync } from './container-env.mjs'
import { appUrl, previewDomain } from '../utils/platform-urls.mjs'

const run = promisify(execFile)

const STORAGE_DIR = process.env.NUXT_PROJECTS_STORAGE_DIR
if (!STORAGE_DIR) {
  console.error('NUXT_PROJECTS_STORAGE_DIR is required (set it in .env)')
  process.exit(1)
}

const HOST = process.env.SHELL_HOST ?? '127.0.0.1'
const PORT = Number(process.env.SHELL_PORT ?? 3200)
const ISOLATION = process.env.SHELL_ISOLATION ?? 'docker'
if (ISOLATION === 'none' && process.env.NODE_ENV === 'production') {
  console.error('SHELL_ISOLATION=none is refused in production: it would give a shell on the server itself')
  process.exit(1)
}

// Seules ces origines peuvent ouvrir un shell (contre le détournement de WebSocket depuis un autre site)
const ALLOWED_ORIGINS = (process.env.SHELL_ALLOWED_ORIGINS ?? `${appUrl()},http://localhost:3000`).split(',').map((o) => o.trim())

const WORKSPACES_DIR = resolve(process.env.NUXT_SHELL_WORKSPACES_DIR ?? join(dirname(resolve(STORAGE_DIR)), 'workspaces'))
const HOMES_DIR = join(WORKSPACES_DIR, '.home')

// Ressources et durées d'une session
const SHELL_MEMORY = process.env.SHELL_MEMORY ?? '1g'
const SHELL_CPUS = process.env.SHELL_CPUS ?? '1'
const SHELL_PIDS = process.env.SHELL_PIDS ?? '256'
const IDLE_MS = Number(process.env.SHELL_IDLE_MINUTES ?? 15) * 60 * 1000
const MAX_MS = Number(process.env.SHELL_MAX_MINUTES ?? 120) * 60 * 1000
const MAX_SESSIONS = Number(process.env.SHELL_MAX_SESSIONS ?? 4)
// Un shell peut remplir le disque (node_modules, téléchargements) : au-delà de cette taille (dossier de travail + dossier personnel), la session est coupée
const MAX_BYTES = Number(process.env.SHELL_MAX_MB ?? 2048) * 1024 * 1024
// Un seul fichier ne peut pas dépasser cette taille (ulimit fsize du conteneur)
const MAX_FILE_BYTES = Number(process.env.SHELL_MAX_FILE_MB ?? 1024) * 1024 * 1024
// Liens publics : les ports ci-dessous sont publiés par le conteneur sur 127.0.0.1 (plage de ports propre à chaque session),
// le serveur d'aperçu (shell-preview.mjs) les expose en https://sh-<code>.<domaine>. SHELL_PREVIEW_PORTS vide : fonction désactivée.
const PREVIEW_HTTP_PORT = Number(process.env.SHELL_PREVIEW_PORT ?? 3300)
const PREVIEW_DOMAIN = previewDomain()
const PREVIEW_PORTS = (process.env.SHELL_PREVIEW_PORTS ?? '3000,3001,4000,4200,4321,5000,5173,8000,8080,8888').split(',').map((value) => Number(value.trim())).filter((port) => port > 1023 && port < 65536)
// SHELL_PREVIEW_ALLOW_NO_WARNING=0 : la page d'avertissement est toujours affichée, personne ne peut la désactiver
const ALLOW_NO_WARNING = process.env.SHELL_PREVIEW_ALLOW_NO_WARNING !== '0'
const MAX_LINKS_PER_SESSION = Number(process.env.SHELL_MAX_LINKS ?? 3)
// Adresse choisie pour un lien : <nom>.<domaine>, 3 à 40 caractères. Le nom peut être celui que l'on veut (avec ou sans « sh- »),
// tant qu'il n'est servi par rien d'autre : projets, sites et services publiés, noms réservés, autres sites du serveur, autres liens.
const LINK_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/
// Mots d'hameçonnage courants : refusés dans un nom de lien (le lien reste sous *.domaine, de confiance pour un visiteur)
const BLOCKED_WORDS = ['login', 'signin', 'sign-in', 'password', 'passwd', 'account', 'secure', 'verify', 'wallet', 'bank', 'paypal', 'stripe', 'apple', 'icloud', 'google', 'gmail', 'microsoft', 'office365', 'outlook', 'facebook', 'instagram', 'whatsapp', 'amazon', 'netflix', 'binance', 'coinbase', 'metamask', 'deplay', 'clerk', 'github', 'admin', 'support', 'billing']
// Noms réservés de la plateforme (config/reserved-names.txt, lu à chaque vérification) et noms techniques
const ALWAYS_RESERVED = ['www', 'app', 'api', 'mail', 'smtp', 'imap', 'pop', 'ftp', 'ns1', 'ns2', 'static', 'assets', 'cdn', 'status', 'docs', 'dashboard', 'auth', 'accounts', 'clerk', 'localhost']
// Durées proposées (minutes) ; sans durée, le lien dure autant que la session
const LINK_TTLS = [15, 30, 60, 120]
const PREVIEW_HOST_RANGE = { min: 20000, max: 20990 }
const SEED_TIMEOUT_MS = 10 * 60 * 1000

const SANDBOX_UID = process.getuid && process.getuid() !== 0 ? process.getuid() : 10001
const SANDBOX_GID = process.getgid && process.getgid() !== 0 ? process.getgid() : 10001

const RUNTIMES = JSON.parse(readFileSync(new URL('../config/runtimes.json', import.meta.url), 'utf8'))
const DEFAULT_IMAGE = process.env.SHELL_IMAGE ?? RUNTIMES.node.shellImage ?? RUNTIMES.node.image
const CLONE_IMAGE = process.env.CLONE_IMAGE ?? 'docker.io/alpine/git'
// Commande « dpl » (processus en arrière plan), copiée dans le dossier personnel de chaque session
const DPL_SCRIPT = readFileSync(new URL('./dpl.sh', import.meta.url), 'utf8')
const BRIDGE = fileURLToPath(new URL('./pty-bridge.py', import.meta.url))
const CONTAINER_PREFIX = 'deplay-shell-'

const prisma = new PrismaClient()

const clock = () => new Date().toLocaleTimeString('en-GB', { hour12: false })
const log = (message) => console.log(`[${clock()}] ${message}`)
const sha256 = (value) => createHash('sha256').update(value).digest('hex')

// Variables sensibles : jamais transmises aux commandes (mêmes règles que le worker de build)
const RESERVED_ENV = new Set(['PATH', 'HOME', 'LANG', 'CI', 'HOSTNAME', 'NODE_OPTIONS', 'LD_PRELOAD', 'LD_LIBRARY_PATH', 'TERM'])
function projectEnvironment(json) {
  const result = {}
  for (const { key, value } of readEnvVars(json)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || RESERVED_ENV.has(key) || key.startsWith('npm_config_') || key.startsWith('GIT_')) continue
    result[key] = String(value)
  }
  return result
}

// Authentification git pour un dépôt privé : l'en-tête passe par l'environnement, jamais par la ligne de commande
function gitAuthEnv(token) {
  const basic = Buffer.from(`x-access-token:${token}`).toString('base64')
  return {
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
  }
}

// Environnement minimal des commandes docker : ni les secrets de l'application ni ceux d'un projet
function dockerEnv(extra = {}) {
  const keep = ['PATH', 'HOME', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS', 'TMPDIR']
  const env = {}
  for (const key of keep) if (process.env[key]) env[key] = process.env[key]
  return { ...env, ...extra }
}

function docker(args, env = {}, timeoutMs = 30_000) {
  return new Promise((done) => {
    const child = spawn('docker', args, { env: dockerEnv(env) })
    let out = ''
    let err = ''
    child.stdout.on('data', (d) => { out += d })
    child.stderr.on('data', (d) => { err += d })
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs)
    child.on('error', (error) => { clearTimeout(timer); done({ code: 1, out, err: error.message }) })
    child.on('close', (code) => { clearTimeout(timer); done({ code, out, err }) })
  })
}

const safeKey = (value) => String(value).replace(/[^A-Za-z0-9_-]/g, '_')
const workspaceOf = (project) => join(WORKSPACES_DIR, project.id)
const homeOf = (ownerId) => join(HOMES_DIR, safeKey(ownerId))
const lockOf = (project) => join(WORKSPACES_DIR, `${project.id}.session`)
// Posé par l'application pendant qu'elle lit ou réécrit le dossier de travail (appliquer, récupérer)
const syncLockOf = (project) => join(WORKSPACES_DIR, `${project.id}.sync-lock`)
const syncMetaOf = (project) => join(WORKSPACES_DIR, `${project.id}.sync.json`)
const SYNC_LOCK_MAX_AGE_MS = 10 * 60 * 1000
const containerOf = (project) => `${CONTAINER_PREFIX}${project.id}`
const imageOf = (project) => process.env.SHELL_IMAGE ?? RUNTIMES[project.runtime]?.shellImage ?? DEFAULT_IMAGE

// Réglages de sécurité communs aux conteneurs de ce serveur : ceux des builds, sans réseau d'entrée
function sandboxArgs({ name, memory, cpus, pids }) {
  return [
    '--name', name,
    '--user', `${SANDBOX_UID}:${SANDBOX_GID}`,
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '--read-only', '--tmpfs', '/tmp:rw,exec,nosuid,size=512m',
    '--memory', memory, '--memory-swap', memory,
    '--cpus', cpus, '--pids-limit', pids,
  ]
}

// Les liens symboliques d'un dossier copié ne doivent pas pointer ailleurs sur le serveur
async function removeSymlinks(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isSymbolicLink()) await rm(path, { force: true })
    else if (entry.isDirectory()) await removeSymlinks(path)
  }
}

// Première ouverture : crée le dossier de travail à côté, puis l'échange (jamais de dossier à moitié rempli)
async function seedWorkspace(project, cloneToken, say) {
  const target = workspaceOf(project)
  if (await stat(target).catch(() => null)) return

  await mkdir(WORKSPACES_DIR, { recursive: true })
  const staging = `${target}.seeding`
  await rm(staging, { recursive: true, force: true })

  if (project.type === 'shell' && project.source === 'upload') {
    // Projet de type shell sans dépôt : un dossier de travail vide
    await mkdir(staging, { recursive: true })
  } else if (project.source === 'upload') {
    say('Copying the project files into your workspace…')
    await cp(join(resolve(STORAGE_DIR), project.name), staging, { recursive: true })
    await removeSymlinks(staging)
  } else {
    if (!/^[\w.-]+\/[\w.-]+$/.test(project.repository)) throw new Error(`invalid repository "${project.repository}"`)
    say(`Cloning ${project.repository} (${project.branch})…${cloneToken ? '' : ' (no GitHub token: only public repositories work)'}`)
    await mkdir(staging, { recursive: true })
    const url = `https://github.com/${project.repository}.git`
    // Un clone sans --branch prend la branche principale du dépôt : c'est le repli quand la branche du projet n'existe pas
    const attempt = async (branch) => {
      const args = branch ? ['clone', '--branch', branch, url, '.'] : ['clone', url, '.']
      if (ISOLATION === 'docker') {
        const name = `${CONTAINER_PREFIX}seed-${project.id}`
        const result = await docker(
          ['run', '--rm', ...sandboxArgs({ name, memory: '1g', cpus: '1', pids: '256' }),
            '-v', `${staging}:/work`, '-w', '/work', '-e', 'HOME=/tmp', '-e', 'GIT_TERMINAL_PROMPT=0',
            ...Object.keys(cloneToken ? gitAuthEnv(cloneToken) : {}).flatMap((key) => ['-e', key]),
            '--entrypoint', 'git', CLONE_IMAGE, ...args],
          cloneToken ? gitAuthEnv(cloneToken) : {},
          SEED_TIMEOUT_MS,
        )
        if (result.code !== 0) throw new Error(`git clone failed: ${result.err.trim().split('\n').slice(-2).join(' ')}`)
      } else {
        await run('git', args, { cwd: staging, timeout: SEED_TIMEOUT_MS, env: { ...dockerEnv(), GIT_TERMINAL_PROMPT: '0', ...(cloneToken ? gitAuthEnv(cloneToken) : {}) } })
      }
    }
    try {
      await attempt(project.branch)
    } catch (error) {
      if (!/Remote branch .* not found/.test(error.message)) {
        await rm(staging, { recursive: true, force: true })
        throw error
      }
      say(`Branch "${project.branch}" not found: using the repository's default branch…`)
      await rm(staging, { recursive: true, force: true })
      await mkdir(staging, { recursive: true })
      try {
        await attempt('')
      } catch (retry) {
        await rm(staging, { recursive: true, force: true })
        throw retry
      }
    }
  }
  await rename(staging, target)
  if (project.source === 'upload' && project.type !== 'shell') {
    // Le dossier de travail est identique au projet à cet instant : l'application s'en sert pour repérer les modifications ultérieures
    const meta = JSON.parse(await readFile(syncMetaOf(project), 'utf8').catch(() => '{}'))
    await writeFile(syncMetaOf(project), JSON.stringify({ ...meta, syncedAt: Date.now() }))
  }
}

// Fichier de démarrage de bash, réécrit à chaque session : invite, accueil, puis le ~/.bashrc de l'utilisateur
async function writeRcfile(home, project) {
  const lines = [
    '# Écrit par Deplay à chaque ouverture du shell : ajoutez vos réglages dans ~/.bashrc',
    '[ -f "$HOME/.bashrc" ] && . "$HOME/.bashrc"',
    'export PATH="$HOME/.deplay-bin:$PATH"',
    `export PS1='\\[\\e[38;5;75m\\]deplay\\[\\e[0m\\]:\\[\\e[2m\\]${project.name}\\[\\e[0m\\] \\w \\$ '`,
    `printf '\\033[2mProject \\033[0m%s\\033[2m · workspace in /work · home in ~ (kept between sessions)\\033[0m\\n' '${project.name}'`,
    "printf '\\033[2mNo inbound ports are exposed. Closing the last tab ends the session. Run dpl start <command> to keep a process running in the background (dpl help).\\033[0m\\n'",
  ]
  // Chaque onglet a son propre environnement : l'accès GitHub est annoncé seulement dans ceux qui l'ont
  lines.push("[ -n \"$DEPLAY_ENV_LOADED\" ] && printf '\\033[2mThe project environment variables are loaded in this tab (secrets: run only code you trust).\\033[0m\\n'")
  lines.push("[ -n \"$GIT_CONFIG_COUNT\" ] && printf '\\033[2mGitHub access is on in this tab: git push works with your GitHub account.\\033[0m\\n'")
  if (project.source === 'git') {
    lines.push(`git config --global user.email >/dev/null 2>&1 || printf '\\033[2mBefore committing, set your identity: git config --global user.name "Your Name" && git config --global user.email "you@example.com"\\033[0m\\n'`)
  }
  await writeFile(join(home, '.deplay-bashrc'), lines.join('\n') + '\n')
  // Réécrite à chaque session : la version du serveur de shell fait foi
  await mkdir(join(home, '.deplay-bin'), { recursive: true })
  await writeFile(join(home, '.deplay-bin', 'dpl'), DPL_SCRIPT, { mode: 0o755 })
  await chmod(join(home, '.deplay-bin', 'dpl'), 0o755)
  // git refuse parfois les dossiers dont le propriétaire diffère à cause du mappage d'utilisateurs du conteneur
  const gitconfig = join(home, '.gitconfig')
  if (!(await stat(gitconfig).catch(() => null))) await writeFile(gitconfig, '[safe]\n\tdirectory = *\n')
}

// ───────────── sessions ─────────────
// Une session = un projet ouvert = un conteneur (ou un dossier en mode « none »). Chaque onglet du navigateur est un terminal
// de plus dans ce même conteneur (docker exec) : un serveur lancé dans un onglet reste visible depuis les autres.
// La session se termine quand le dernier onglet se ferme, ou sur délai d'inactivité, durée maximale, disque plein.
const sessions = new Map() // projectId -> session
const starting = new Map() // projectId -> Promise<session> (ouverture en cours)
const sessionByOwner = new Map() // ownerId -> projectId
const MAX_TABS = Number(process.env.SHELL_MAX_TABS ?? 6)

async function directoryBytes(...dirs) {
  const result = await run('du', ['-sk', ...dirs], { timeout: 20_000 }).catch(() => null)
  if (!result) return 0
  return result.stdout.split('\n').filter(Boolean).reduce((sum, line) => sum + (Number.parseInt(line, 10) || 0) * 1024, 0)
}

function send(ws, message) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message))
}

// Erreur qui ferme la connexion avec un code et un message lisibles par l'utilisateur
function refusal(closeCode, text) {
  return Object.assign(new Error(text), { closeCode, text })
}

const broadcast = (session, message) => session.tabs.forEach((tab) => send(tab.ws, message))

// Ouvre la session d'un projet : prépare le dossier de travail, puis démarre le conteneur
async function startSession(project, ticket, say) {
  const dir = workspaceOf(project)
  const home = homeOf(ticket.ownerId)
  const name = containerOf(project)
  let hostPorts = new Map() // port du conteneur -> port sur 127.0.0.1

  // Le verrou est posé avant de regarder si l'application travaille sur le dossier (elle fait l'inverse) : l'un des deux voit l'autre
  await mkdir(WORKSPACES_DIR, { recursive: true })
  await writeFile(lockOf(project), String(process.pid))
  try {
    const syncing = await stat(syncLockOf(project)).catch(() => null)
    if (syncing && Date.now() - syncing.mtimeMs < SYNC_LOCK_MAX_AGE_MS) throw new Error('the workspace is being synchronised with the project: try again in a moment')
    say('Preparing your workspace…')
    await seedWorkspace(project, ticket.cloneToken, say)
    await mkdir(home, { recursive: true })
    await writeRcfile(home, project)

    if (ISOLATION === 'docker') {
      await docker(['rm', '-f', name])
      // Seules les variables du runtime vivent dans le conteneur ; celles du projet (secrets) sont chargées par onglet, sur demande
      const env = { ...(RUNTIMES[project.runtime]?.env ?? {}) }
      // Le conteneur ne fait qu'attendre : chaque onglet y lance son propre bash. La boucle de bash (PID 1) récupère les processus orphelins.
      // Ports publiés sur 127.0.0.1 seulement : jamais joignables d'Internet sans passer par un lien public
      let started
      for (let attempt = 0; attempt < 5; attempt++) {
        const base = PREVIEW_PORTS.length ? PREVIEW_HOST_RANGE.min + Math.floor(Math.random() * (PREVIEW_HOST_RANGE.max - PREVIEW_HOST_RANGE.min - PREVIEW_PORTS.length)) : 0
        const publish = PREVIEW_PORTS.flatMap((port, index) => ['-p', `127.0.0.1:${base + index}:${port}`])
        started = await docker([
          'run', '-d', '--rm', ...sandboxArgs({ name, memory: SHELL_MEMORY, cpus: SHELL_CPUS, pids: SHELL_PIDS }),
          '-v', `${dir}:/work`, '-v', `${home}:/home/dev`, '-w', '/work', ...publish,
          '-e', 'HOME=/home/dev', ...Object.keys(env).flatMap((key) => ['-e', key]),
          '--ulimit', `fsize=${MAX_FILE_BYTES}:${MAX_FILE_BYTES}`, '--stop-timeout', '2', '--entrypoint', 'bash', imageOf(project), '-c', 'trap "exit 0" TERM; while :; do sleep 3600 & wait $!; done',
        ], env, 120_000)
        if (started.code === 0) { hostPorts = new Map(PREVIEW_PORTS.map((port, index) => [port, base + index])); break }
        if (!/address already in use|bind|port is already allocated/i.test(started.err)) break
        await docker(['rm', '-f', name])
      }
      if (started.code !== 0) throw new Error(`could not start the container: ${started.err.trim().split('\n').slice(-1)[0]}`)
    }
  } catch (error) {
    await unlink(lockOf(project)).catch(() => {})
    throw error
  }

  const started = Date.now()
  const session = { project, ownerId: ticket.ownerId, dir, home, name, hostPorts, tabs: new Set(), lastInput: Date.now(), started, ended: false, timers: [] }
  sessions.set(project.id, session)
  sessionByOwner.set(ticket.ownerId, project.id)
  log(`shell open: ${project.name} (${sessions.size} active)`)

  let warned = false
  session.timers.push(setInterval(() => {
    const idle = Date.now() - session.lastInput
    if (idle > IDLE_MS) endSession(session, 'Closed after being idle too long.')
    else if (idle > IDLE_MS - 60_000 && !warned) { warned = true; broadcast(session, { t: 'msg', text: 'This session closes in about a minute if nothing is typed.' }) }
    if (Date.now() - started > MAX_MS) endSession(session, 'Maximum session length reached.')
    utimes(lockOf(project), new Date(), new Date()).catch(() => {})
  }, 15_000))
  let measuring = false
  session.timers.push(setInterval(async () => {
    if (measuring) return
    measuring = true
    const size = await directoryBytes(dir, home).finally(() => { measuring = false })
    if (size > MAX_BYTES) endSession(session, `Storage limit reached (${Math.round(MAX_BYTES / 1024 / 1024)} MB for the workspace and home): session closed. Delete files, then reopen.`)
  }, 10_000))
  return session
}

// Session du projet : celle qui existe, celle qui s'ouvre, ou une nouvelle
async function acquireSession(project, ticket, say) {
  const open = sessions.get(project.id)
  if (open) return open
  const pending = starting.get(project.id)
  if (pending) return await pending

  if (sessionByOwner.has(ticket.ownerId)) throw refusal(4409, 'A shell is already open on another project of your account. Close it first.')
  if (sessions.size + starting.size >= MAX_SESSIONS) throw refusal(4429, 'The server has too many open shells right now. Try again in a few minutes.')
  sessionByOwner.set(ticket.ownerId, project.id)
  const promise = startSession(project, ticket, say)
  starting.set(project.id, promise)
  try {
    return await promise
  } catch (error) {
    sessionByOwner.delete(ticket.ownerId)
    throw error
  } finally {
    starting.delete(project.id)
  }
}

// Ajoute un terminal (un onglet) à la session
function addTab(session, ws, ticket, size) {
  if (session.ended) throw refusal(4409, 'The session just ended. Open the shell again.')
  if (session.tabs.size >= MAX_TABS) throw refusal(4430, `A session has at most ${MAX_TABS} tabs.`)
  const { project } = session
  // Dossier du suivi des processus lancés avec « dpl » : dans le workspace (ignoré par Apply et par le déploiement de dossiers)
  const env = { DPL_DIR: ISOLATION === 'docker' ? '/work/.deplay/jobs' : join(session.dir, '.deplay', 'jobs') }
  // À la demande de l'utilisateur seulement : les variables d'environnement du projet (elles contiennent des secrets)
  if (ticket.projectEnv) Object.assign(env, projectEnvironment(project.envVars), { DEPLAY_ENV_LOADED: '1' })
  Object.assign(env, { TERM: 'xterm-256color', COLORTERM: 'truecolor', LANG: 'C.UTF-8' })
  // À la demande de l'utilisateur seulement : son jeton GitHub vit dans l'environnement de cet onglet (rien n'est écrit sur disque)
  if (ticket.gitPush && ticket.cloneToken) Object.assign(env, gitAuthEnv(ticket.cloneToken))

  let command
  let spawnEnv
  let cwd
  let prepared = null
  if (ISOLATION === 'docker') {
    // Variables de l'onglet (dont celles du projet) : fichier privé lu par « docker exec », jamais l'environnement du pont python3
    // ni celui de podman, qui tournent sur l'hôte (voir container-env.mjs)
    prepared = containerEnvSync(env)
    command = [
      'docker', 'exec', '-it', '-w', '/work', '-e', 'HOME=/home/dev', ...prepared.args,
      session.name, 'bash', '--rcfile', '/home/dev/.deplay-bashrc', '-i',
    ]
    spawnEnv = dockerEnv(prepared.env)
    cwd = process.cwd()
  } else {
    command = ['bash', '--rcfile', join(session.home, '.deplay-bashrc'), '-i']
    spawnEnv = { ...dockerEnv(env), HOME: session.home, BASH_SILENCE_DEPRECATION_WARNING: '1' }
    cwd = session.dir
  }

  const child = spawn('python3', [BRIDGE, String(size.cols), String(size.rows), '--', ...command], {
    cwd,
    env: spawnEnv,
    stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
  })
  const tab = { ws, child, session, closed: false }
  // Le fichier de variables ne sert qu'au lancement de « docker exec »
  if (prepared) {
    const timer = setTimeout(prepared.cleanup, 30_000)
    child.once('exit', () => { clearTimeout(timer); prepared.cleanup() })
  }
  session.tabs.add(tab)
  session.lastInput = Date.now()
  child.on('error', (error) => { send(ws, { t: 'msg', text: `Could not start the shell: ${error.message}` }); closeTab(tab, 1) })

  child.stdout.on('data', (chunk) => {
    if (ws.readyState !== ws.OPEN) return
    ws.send(chunk, { binary: true })
    // Le navigateur ne suit pas : on suspend la lecture plutôt que d'accumuler en mémoire
    if (ws.bufferedAmount > 1024 * 1024) {
      child.stdout.pause()
      const wait = setInterval(() => {
        if (ws.readyState !== ws.OPEN || ws.bufferedAmount < 256 * 1024) { clearInterval(wait); child.stdout.resume() }
        else if (ws.bufferedAmount > 32 * 1024 * 1024) {
          clearInterval(wait)
          send(ws, { t: 'msg', text: 'The connection is too slow: tab closed.' })
          closeTab(tab, 1)
        }
      }, 100)
    }
  })
  child.stderr.on('data', () => {})
  child.on('exit', (code) => closeTab(tab, code ?? 0))

  send(ws, { t: 'ready', idleMinutes: Math.round(IDLE_MS / 60000), maxMinutes: Math.round(MAX_MS / 60000), tabs: session.tabs.size, previewPorts: PREVIEW_PORTS, canSkipWarning: ALLOW_NO_WARNING, linkTtls: LINK_TTLS, previewDomain: PREVIEW_DOMAIN, links: preview.list(session).map(preview.publicView) })
  return tab
}

// Ferme un onglet ; le dernier onglet fermé termine la session
function closeTab(tab, code, wsAlreadyClosed = false) {
  if (tab.closed) return
  tab.closed = true
  const { session } = tab
  session.tabs.delete(tab)
  tab.child.kill('SIGKILL')
  if (!wsAlreadyClosed) {
    const last = session.tabs.size === 0
    send(tab.ws, { t: 'exit', code, session: last })
    if (tab.ws.readyState === tab.ws.OPEN) tab.ws.close(1000, 'tab closed')
  }
  if (session.tabs.size === 0) endSession(session)
}

function endSession(session, reason) {
  if (session.ended) return
  session.ended = true
  session.timers.forEach(clearInterval)
  const { project } = session
  sessions.delete(project.id)
  if (sessionByOwner.get(session.ownerId) === project.id) sessionByOwner.delete(session.ownerId)
  for (const tab of [...session.tabs]) {
    tab.closed = true
    tab.child.kill('SIGKILL')
    if (reason) send(tab.ws, { t: 'msg', text: reason })
    send(tab.ws, { t: 'exit', code: 0, session: true })
    if (tab.ws.readyState === tab.ws.OPEN) tab.ws.close(1000, 'session ended')
  }
  session.tabs.clear()
  if (preview.list(session).length) log(`audit: links closed project=${project.name} owner=${session.ownerId} count=${preview.list(session).length}`)
  preview.removeAll(session)
  if (ISOLATION === 'docker') docker(['rm', '-f', session.name]).catch(() => {})
  unlink(lockOf(project)).catch(() => {})
  log(`shell closed: ${project.name} after ${Math.round((Date.now() - session.started) / 1000)}s`)
}

// Billet à usage unique : vérifié, marqué utilisé, puis son éventuel jeton GitHub est effacé
async function consumeTicket(raw) {
  if (typeof raw !== 'string' || !/^[0-9a-f]{64}$/.test(raw)) return null
  const tokenHash = sha256(raw)
  const claimed = await prisma.shellTicket.updateMany({
    where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  })
  if (claimed.count !== 1) return null
  const ticket = await prisma.shellTicket.findUnique({ where: { tokenHash } })
  if (ticket?.cloneToken) await prisma.shellTicket.update({ where: { id: ticket.id }, data: { cloneToken: null } })
  return ticket
}

async function resetWorkspace(ws, project) {
  const dir = workspaceOf(project)
  if (sessions.has(project.id)) throw new Error('A shell is open on this project: close it first.')
  if (ISOLATION === 'docker') {
    // Les fichiers créés dans le conteneur peuvent appartenir à un autre utilisateur de l'hôte : on les supprime depuis un conteneur
    await docker(['run', '--rm', ...sandboxArgs({ name: `${CONTAINER_PREFIX}reset-${project.id}`, memory: '256m', cpus: '1', pids: '128' }),
      '-v', `${dir}:/work`, '--entrypoint', 'find', imageOf(project), '/work', '-mindepth', '1', '-delete'], {}, 120_000)
  }
  await rm(dir, { recursive: true, force: true })
  await rm(syncMetaOf(project), { force: true })
  send(ws, { t: 'reset', ok: true })
}

const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })

// ───────────── liens publics ─────────────
// Les requêtes reçues par un lien comptent comme de l'activité (le délai d'inactivité ne coupe pas une démonstration), la durée maximale reste la limite
const preview = createPreview({ domain: PREVIEW_DOMAIN, log, onActivity: (session) => { session.lastInput = Date.now() } })

setInterval(() => { for (const session of preview.expire()) broadcastLinks(session) }, 15_000).unref()

function broadcastLinks(session) {
  broadcast(session, { t: 'links', links: preview.list(session).map(preview.publicView) })
}

async function reservedNames() {
  const content = await readFile(resolve(process.cwd(), 'config/reserved-names.txt'), 'utf8').catch(() => '')
  return content.split('\n').map((line) => line.replace(/#.*/, '').trim()).flatMap((line) => line.split(/\s+/)).filter(Boolean)
}

// Ce nom est-il déjà servi par un autre site du serveur (ex. un site aaPanel) ? On interroge nginx en local avec ce nom d'hôte :
// la réponse « lien inactif » de ce serveur d'aperçu (en-tête X-Deplay-Preview) prouve qu'aucun autre site ne le porte.
function servedByAnotherSite(name) {
  return new Promise((resolve) => {
    const host = `${name}.${PREVIEW_DOMAIN}`
    const req = httpsRequest({ host: '127.0.0.1', port: 443, path: '/', method: 'GET', servername: host, headers: { host, 'user-agent': 'deplay-link-check' }, rejectUnauthorized: false, timeout: 2000 }, (res) => {
      res.resume()
      resolve(!res.headers['x-deplay-preview'])
    })
    // Pas de nginx joignable (développement) ou pas de réponse : on ne peut rien affirmer, on laisse passer
    req.on('timeout', () => { req.destroy(); resolve(false) })
    req.on('error', () => resolve(false))
    req.end()
  })
}

// Le nom demandé est-il utilisable ? Renvoie { ok, error }
async function checkLinkName(name) {
  if (!name) return { ok: true }
  if (!LINK_NAME_PATTERN.test(name)) return { ok: false, error: 'Use 3–40 lowercase letters, digits or dashes (not at the start or the end).' }
  const word = BLOCKED_WORDS.find((blocked) => name.includes(blocked))
  if (word) return { ok: false, error: `The name cannot contain "${word}" (it could be mistaken for a real service). Choose another one.` }
  if (name.startsWith('sh-') && /^sh-[a-f0-9]{24}$/.test(name)) return { ok: false, error: 'This form of name is used for random links. Choose another one.' }
  if (ALWAYS_RESERVED.includes(name) || (await reservedNames()).includes(name)) return { ok: false, error: 'This name is reserved. Choose another one.' }
  if (preview.links.has(name)) return { ok: false, error: 'This name is already used by an active link.' }
  if (await prisma.project.findUnique({ where: { name }, select: { id: true } }).catch(() => null)) return { ok: false, error: 'This name belongs to a Deplay project. Choose another one.' }
  if (await servedByAnotherSite(name)) return { ok: false, error: `${name}.${PREVIEW_DOMAIN} is already served by another site.` }
  return { ok: true }
}

// Le serveur de l'utilisateur répond-il sur ce port ? (appel local, sans lien public)
function probePort(hostPort) {
  return new Promise((resolve) => {
    const req = httpRequest({ host: '127.0.0.1', port: hostPort, path: '/', method: 'GET', timeout: 2500, headers: { 'user-agent': 'deplay-link-check', accept: '*/*' } }, (res) => {
      res.resume()
      resolve({ listening: true, status: res.statusCode })
    })
    req.on('timeout', () => { req.destroy(); resolve({ listening: false, error: 'no answer within 2.5 s' }) })
    req.on('error', () => resolve({ listening: false, error: 'connection refused or reset' }))
    req.end()
  })
}

// Crée un lien pour un port de la session : renvoie { link } ou { error }
async function createPreviewLink(session, port, ip, { warning = true, name = '', ttlMinutes = null } = {}) {
  const account = await prisma.account.findUnique({ where: { userId: session.ownerId }, select: { linksDisabled: true } }).catch(() => null)
  if (account?.linksDisabled) return { error: 'Public links are turned off for this account.' }
  if (!warning && !ALLOW_NO_WARNING) return { error: 'Links without the warning page are turned off on this server.' }
  if (!PREVIEW_PORTS.includes(port)) return { error: `Port ${port} cannot be shared. Available: ${PREVIEW_PORTS.join(', ')}.` }
  if (preview.list(session).length >= MAX_LINKS_PER_SESSION) return { error: `At most ${MAX_LINKS_PER_SESSION} public links per session. Stop one first.` }
  if (preview.list(session).some((link) => link.port === port)) return { error: `Port ${port} is already shared.` }
  // En mode « none » (développement), le serveur de l'utilisateur écoute directement sur la machine
  const hostPort = ISOLATION === 'docker' ? session.hostPorts.get(port) : port
  if (!hostPort) return { error: 'Public links are not available for this session.' }
  const nameCheck = await checkLinkName(name)
  if (!nameCheck.ok) return { error: nameCheck.error }
  // Un autre onglet a pu prendre le nom pendant la vérification
  if (name && preview.links.has(name)) return { error: 'This name is already used by an active link.' }
  if (ttlMinutes !== null && !LINK_TTLS.includes(ttlMinutes)) return { error: `Duration must be one of ${LINK_TTLS.join(', ')} minutes, or until the shell closes.` }
  const link = preview.create(session, port, hostPort, { warning, name, expiresAt: ttlMinutes ? Date.now() + ttlMinutes * 60_000 : null })
  log(`audit: link created project=${session.project.name} owner=${session.ownerId} ip=${ip} port=${port} slug=${link.slug} warning=${warning ? 'on' : 'OFF'} ttl=${ttlMinutes ?? 'session'}`)
  return { link }
}

// Ferme des liens : par code, par port, ou tous (« all »). Renvoie le nombre de liens fermés.
function stopPreviewLinks(session, selector) {
  let count = 0
  for (const link of preview.list(session)) {
    if (selector === 'all' || selector === link.slug || String(selector) === String(link.port)) {
      preview.remove(link.slug)
      log(`audit: link closed project=${session.project.name} owner=${session.ownerId} slug=${link.slug}`)
      count++
    }
  }
  return count
}

// Options d'un lien demandées par le navigateur ou la CLI
function linkOptions(message) {
  const ttl = message.ttl === null || message.ttl === undefined || message.ttl === '' || message.ttl === 'session' ? null : Number(message.ttl)
  return { warning: message.warning !== false, name: typeof message.name === 'string' ? message.name.trim().toLowerCase() : '', ttlMinutes: Number.isFinite(ttl) ? ttl : null }
}

async function shareLink(tab, message, ip) {
  const result = await createPreviewLink(tab.session, Number(message.port), ip, linkOptions(message))
  if (result.error) send(tab.ws, { t: 'share-error', text: result.error })
  else broadcastLinks(tab.session)
}

// Vérification avant création : le port est-il partageable, le nom libre, le serveur de l'utilisateur répond-il ?
async function checkLink(session, message) {
  const options = linkOptions(message)
  const port = Number(message.port)
  const portOk = PREVIEW_PORTS.includes(port)
  const nameCheck = await checkLinkName(options.name)
  const hostPort = ISOLATION === 'docker' ? session.hostPorts.get(port) : port
  const probe = portOk && hostPort ? await probePort(hostPort) : { listening: false, error: 'port not shareable' }
  const slug = options.name || null
  return {
    t: 'check-result',
    port,
    name: options.name,
    portOk,
    portError: portOk ? null : `Port ${port} cannot be shared. Available: ${PREVIEW_PORTS.join(', ')}.`,
    nameOk: nameCheck.ok,
    nameError: nameCheck.ok ? null : nameCheck.error,
    url: slug ? `https://${slug}.${PREVIEW_DOMAIN}` : null,
    probe,
    ttlOk: options.ttlMinutes === null || LINK_TTLS.includes(options.ttlMinutes),
    full: preview.list(session).length >= MAX_LINKS_PER_SESSION,
    alreadyShared: preview.list(session).some((link) => link.port === port),
  }
}


// ───────────── limites par adresse IP ─────────────
// nginx est le seul à parler à ce serveur (127.0.0.1) : l'adresse du visiteur vient de X-Real-IP
const IP_CONNECTIONS_PER_MINUTE = Number(process.env.SHELL_IP_RATE ?? 30)
const IP_MAX_OPEN = Number(process.env.SHELL_IP_OPEN ?? 15)
const IP_MAX_FAILURES = 10
const IP_BAN_MS = 5 * 60 * 1000
const ipState = new Map() // ip -> { hits: number[], open: number, failures: number[], bannedUntil: number }

function ipOf(req) {
  const forwarded = req.headers['x-real-ip']
  const direct = req.socket.remoteAddress ?? ''
  const fromProxy = direct === '127.0.0.1' || direct === '::1' || direct === '::ffff:127.0.0.1'
  return String(fromProxy && typeof forwarded === 'string' && forwarded ? forwarded : direct).slice(0, 64)
}

function stateOf(ip) {
  let state = ipState.get(ip)
  if (!state) { state = { hits: [], open: 0, failures: [], bannedUntil: 0, manual: false }; ipState.set(ip, state) }
  return state
}

// Faux billets répétés : l'adresse est bloquée quelques minutes
function recordFailure(ip) {
  const state = stateOf(ip)
  const now = Date.now()
  state.failures = state.failures.filter((time) => now - time < 60_000)
  state.failures.push(now)
  if (state.failures.length >= IP_MAX_FAILURES) {
    state.bannedUntil = now + IP_BAN_MS
    log(`audit: ${ip} blocked for ${IP_BAN_MS / 60000} min after repeated invalid tickets`)
  }
}

function admit(ip) {
  const state = stateOf(ip)
  const now = Date.now()
  if (state.bannedUntil > now) return false
  state.hits = state.hits.filter((time) => now - time < 60_000)
  if (state.hits.length >= IP_CONNECTIONS_PER_MINUTE || state.open >= IP_MAX_OPEN) return false
  state.hits.push(now)
  state.open++
  return true
}

setInterval(() => {
  const now = Date.now()
  for (const [ip, state] of ipState) {
    if (state.open === 0 && state.bannedUntil < now && state.hits.every((time) => now - time > 60_000)) ipState.delete(ip)
  }
}, 5 * 60_000).unref()

wss.on('connection', (ws, req) => {
  const ip = ipOf(req)
  let tab = null
  let authenticating = false
  const authTimer = setTimeout(() => ws.close(4401, 'authentication timeout'), 8000)

  ws.on('message', async (data, isBinary) => {
    if (isBinary) return
    let message
    try { message = JSON.parse(data.toString()) } catch { return }

    if (tab) {
      if (message.t === 'i' && typeof message.d === 'string') {
        tab.session.lastInput = Date.now()
        if (tab.child.stdin.writable) tab.child.stdin.write(message.d)
      } else if (message.t === 'r') {
        const cols = Math.max(10, Math.min(Number(message.c) || 80, 500))
        const rows = Math.max(4, Math.min(Number(message.r) || 24, 200))
        const control = tab.child.stdio[3]
        if (control?.writable) control.write(`${cols} ${rows}\n`)
      } else if (message.t === 'check') {
        checkLink(tab.session, message).then((answer) => send(tab.ws, answer))
      } else if (message.t === 'share') {
        shareLink(tab, message, ip)
      } else if (message.t === 'unshare' && typeof message.slug === 'string') {
        if (stopPreviewLinks(tab.session, message.slug)) broadcastLinks(tab.session)
      }
      return
    }

    if (message.t !== 'auth' || authenticating) return
    authenticating = true
    clearTimeout(authTimer)
    try {
      const ticket = await consumeTicket(message.ticket)
      if (!ticket) { recordFailure(ip); log(`audit: refused ticket from ${ip}`); ws.close(4401, 'invalid or expired ticket'); return }
      // Le billet ne suffit pas : le projet doit exister et appartenir encore à ce compte
      const project = await prisma.project.findUnique({ where: { id: ticket.projectId } })
      if (!project || project.ownerId !== ticket.ownerId) { ws.close(4404, 'project not found'); return }
      // Un billet émis juste avant une suspension ou une restriction ne doit pas ouvrir de session
      const account = await prisma.account.findUnique({ where: { userId: ticket.ownerId }, select: { suspendedAt: true, shellDisabled: true } })
      if (project.status === 'suspended' || account?.suspendedAt || account?.shellDisabled) {
        send(ws, { t: 'msg', text: 'Shells are not available for this project or account.' })
        ws.close(4403, 'not allowed')
        return
      }

      if (message.mode === 'reset') {
        log(`audit: workspace reset project=${project.name} owner=${ticket.ownerId} ip=${ip}`)
        await resetWorkspace(ws, project)
        ws.close(1000, 'reset')
        return
      }
      // Commande « deplay share » : gère les liens d'une session déjà ouverte, sans ouvrir de terminal
      if (message.mode === 'links') {
        const session = sessions.get(project.id)
        const finish = (answer) => { send(ws, answer); ws.close(1000, 'done') }
        if (!session || session.ownerId !== ticket.ownerId) {
          finish({ t: 'share-error', text: 'No shell is open on this project. Run `deplay shell` first, start your server there, then share it.' })
          return
        }
        let created = null
        if (message.op === 'check') {
          finish(await checkLink(session, message))
          return
        }
        if (message.op === 'create') {
          const result = await createPreviewLink(session, Number(message.port), ip, linkOptions(message))
          if (result.error) { finish({ t: 'share-error', text: result.error }); return }
          created = result.link.slug
        } else if (message.op === 'stop') {
          if (!stopPreviewLinks(session, typeof message.selector === 'string' || typeof message.selector === 'number' ? message.selector : '')) {
            finish({ t: 'share-error', text: 'No such link.' })
            return
          }
        }
        if (message.op === 'create' || message.op === 'stop') broadcastLinks(session)
        finish({ t: 'links', links: preview.list(session).map(preview.publicView), created })
        return
      }
      const size = {
        cols: Math.max(10, Math.min(Number(message.cols) || 80, 500)),
        rows: Math.max(4, Math.min(Number(message.rows) || 24, 200)),
      }
      const session = await acquireSession(project, ticket, (text) => send(ws, { t: 'msg', text }))
      if (ws.readyState !== ws.OPEN) {
        // Le navigateur est parti pendant la préparation : on n'ouvre pas de terminal, et on libère la session si elle est vide
        if (session.tabs.size === 0) endSession(session)
        return
      }
      tab = addTab(session, ws, ticket, size)
      log(`audit: tab opened project=${project.name} owner=${ticket.ownerId} ip=${ip} tabs=${session.tabs.size} gitPush=${Boolean(ticket.gitPush && ticket.cloneToken)} projectEnv=${Boolean(ticket.projectEnv)} via=${ticket.viaToken ? `cli:${ticket.viaToken}` : 'browser'}`)
    } catch (error) {
      if (error.closeCode) {
        send(ws, { t: 'msg', text: error.text })
        ws.close(error.closeCode, 'refused')
        return
      }
      log(`shell error: ${error.message}`)
      send(ws, { t: 'msg', text: `Could not open the shell: ${error.message}` })
      ws.close(4500, 'error')
    }
  })

  ws.on('close', () => {
    clearTimeout(authTimer)
    if (tab) closeTab(tab, 0, true)
  })
  ws.on('error', () => {})
})

const server = createServer((req, res) => {
  if (req.url === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok')
    return
  }
  res.writeHead(404).end()
})

server.on('upgrade', (req, socket, head) => {
  // Un navigateur envoie toujours l'en-tête Origin : on refuse les autres sites. Sans Origin, c'est un client en ligne de commande
  // (deplay shell) : il ne prouve rien, c'est le billet à usage unique qui l'authentifie.
  const origin = req.headers.origin
  if (origin && !ALLOWED_ORIGINS.includes(origin)) {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n')
    socket.destroy()
    return
  }
  const ip = ipOf(req)
  if (!admit(ip)) {
    socket.write('HTTP/1.1 429 Too Many Requests\r\nRetry-After: 60\r\n\r\n')
    socket.destroy()
    return
  }
  socket.once('close', () => { stateOf(ip).open = Math.max(0, stateOf(ip).open - 1) })
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
})

// Au démarrage : plus aucune session n'est ouverte, on retire les verrous et conteneurs restés d'un arrêt brutal
async function cleanupLeftovers() {
  for (const entry of await readdir(WORKSPACES_DIR).catch(() => [])) {
    if (entry.endsWith('.session')) await unlink(join(WORKSPACES_DIR, entry)).catch(() => {})
    if (entry.endsWith('.sync-lock')) await unlink(join(WORKSPACES_DIR, entry)).catch(() => {})
    if (entry.endsWith('.seeding')) await rm(join(WORKSPACES_DIR, entry), { recursive: true, force: true }).catch(() => {})
  }
  if (ISOLATION !== 'docker') return
  const listing = await docker(['ps', '-a', '--format', '{{.Names}}', '--filter', `name=${CONTAINER_PREFIX}`])
  for (const name of listing.out.split('\n').filter(Boolean)) await docker(['rm', '-f', name])
}

async function shutdown() {
  for (const session of [...sessions.values()]) endSession(session, 'The server is restarting.')
  server.close()
  preview.server.close()
  await prisma.$disconnect()
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)

// Un billet jamais utilisé ne doit pas garder un jeton GitHub en base
async function sweepTickets() {
  await prisma.shellTicket.updateMany({ where: { cloneToken: { not: null }, expiresAt: { lt: new Date() } }, data: { cloneToken: null } }).catch(() => {})
  await prisma.shellTicket.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 60 * 60 * 1000) } } }).catch(() => {})
}
setInterval(sweepTickets, 5 * 60_000).unref()


// ───────────── administration ─────────────
// L'application n'appelle pas ce serveur : elle écrit des ordres en base (kill-session, stop-link, ban-ip…) que l'on lit toutes les 2 secondes,
// et lit l'état publié ici toutes les 5 secondes (RuntimeSnapshot « shell »).
const startedAt = new Date().toISOString()

async function publishSnapshot() {
  const now = Date.now()
  const data = JSON.stringify({
    startedAt,
    maxSessions: MAX_SESSIONS,
    starting: starting.size,
    sessions: [...sessions.values()].map((session) => ({
      projectId: session.project.id,
      projectName: session.project.name,
      ownerId: session.ownerId,
      container: session.name,
      startedAt: new Date(session.started).toISOString(),
      lastInputAt: new Date(session.lastInput).toISOString(),
      tabs: session.tabs.size,
      links: preview.list(session).map((link) => ({ slug: link.slug, port: link.port, url: preview.publicView(link).url, expiresAt: link.expiresAt ? new Date(link.expiresAt).toISOString() : null, warning: link.warning, requests: link.hits.filter((time) => now - time < 10_000).length })),
    })),
    bannedIps: [...ipState].filter(([, state]) => state.bannedUntil > now).map(([ip, state]) => ({ ip, until: new Date(state.bannedUntil).toISOString(), manual: Boolean(state.manual) })),
    openByIp: [...ipState].filter(([, state]) => state.open > 0).map(([ip, state]) => ({ ip, open: state.open })),
  })
  await prisma.runtimeSnapshot.upsert({ where: { key: 'shell' }, create: { key: 'shell', data }, update: { data, updatedAt: new Date() } })
}

async function processCommands() {
  const commands = await prisma.controlCommand.findMany({ where: { target: 'shell', doneAt: null }, orderBy: { createdAt: 'asc' }, take: 20 })
  for (const command of commands) {
    let ok = false
    let result = ''
    try {
      const args = JSON.parse(command.args || '{}')
      if (command.action === 'kill-session') {
        const session = sessions.get(String(args.projectId ?? ''))
        if (session) {
          log(`audit: session closed by the administration project=${session.project.name} owner=${session.ownerId} by=${command.requestedBy}`)
          endSession(session, 'Closed by the platform administration.')
          ok = true
          result = 'session closed'
        } else {
          result = 'No shell is open on this project.'
        }
      } else if (command.action === 'kill-owner') {
        const projectId = sessionByOwner.get(String(args.ownerId ?? ''))
        const session = projectId ? sessions.get(projectId) : null
        if (session) endSession(session, 'Closed by the platform administration.')
        ok = true
        result = session ? 'session closed' : 'no open session'
      } else if (command.action === 'stop-link') {
        const slug = String(args.slug ?? '')
        const link = preview.links.get(slug)
        if (link) {
          preview.remove(slug)
          broadcastLinks(link.session)
          log(`audit: link closed by the administration slug=${slug} owner=${link.session.ownerId} by=${command.requestedBy}`)
          ok = true
          result = 'link closed'
        } else {
          result = 'This link is not active.'
        }
      } else if (command.action === 'ban-ip') {
        const ip = String(args.ip ?? '')
        const minutes = Math.max(1, Math.min(Number(args.minutes) || 60, 7 * 24 * 60))
        const state = stateOf(ip)
        state.bannedUntil = Date.now() + minutes * 60_000
        state.manual = true
        log(`audit: ${ip} blocked for ${minutes} min by the administration by=${command.requestedBy}`)
        ok = true
        result = `blocked for ${minutes} minutes`
      } else if (command.action === 'unban-ip') {
        const state = ipState.get(String(args.ip ?? ''))
        if (state && state.bannedUntil > Date.now()) {
          state.bannedUntil = 0
          state.manual = false
          state.failures = []
          ok = true
          result = 'unblocked'
        } else {
          result = 'This address is not blocked.'
        }
      } else {
        result = `unknown command "${command.action}"`
      }
    } catch (error) {
      result = error.message
    }
    await prisma.controlCommand.update({ where: { id: command.id }, data: { doneAt: new Date(), ok, result: result.slice(0, 300) } }).catch(() => {})
  }
}

let busy = false
setInterval(async () => {
  if (busy) return
  busy = true
  try { await processCommands() } catch (error) { log(`commands failed: ${error.message}`) } finally { busy = false }
}, 2000).unref()
setInterval(() => { publishSnapshot().catch((error) => log(`snapshot failed: ${error.message}`)) }, 5000).unref()

await mkdir(HOMES_DIR, { recursive: true })
await sweepTickets()
await cleanupLeftovers()
preview.server.listen(PREVIEW_HTTP_PORT, HOST, () => log(`Preview proxy on ${HOST}:${PREVIEW_HTTP_PORT} · domain: ${PREVIEW_DOMAIN} · ports: ${PREVIEW_PORTS.join(',') || 'none'}`))
publishSnapshot().catch(() => {})
server.listen(PORT, HOST, () => {
  log(`Shell server on ${HOST}:${PORT} · isolation: ${ISOLATION} · workspaces: ${WORKSPACES_DIR}`)
  log(`Limits: ${MAX_SESSIONS} sessions, ${SHELL_MEMORY} RAM, ${SHELL_CPUS} CPU, idle ${IDLE_MS / 60000} min, max ${MAX_MS / 60000} min`)
})
