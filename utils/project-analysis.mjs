// Analyse d'un projet avant son premier déploiement : ce qu'il contient, ce que Deplay sait en faire, et ce qui le ferait échouer.
// Module pur (aucun réseau, aucun accès disque) : l'application le fait tourner sur un « instantané » du projet (liste des fichiers et
// contenu des fichiers utiles), construit côté serveur pour un dépôt GitHub (utils/github-snapshot.mjs) ou depuis le navigateur pour
// des fichiers déposés (utils/upload-snapshot.ts). Les mêmes règles servent donc aux deux sources, et les tests les rejouent sans réseau.
//
// Niveaux : « error » = le déploiement échouera presque sûrement (bloque l'étape) ; « warn » = risque réel ou réglage à revoir ;
// « info » = bon à savoir ; « ok » = contrôle réussi (affiché en résumé). Chaque constat peut porter des corrections (`fixes`) :
// un correctif est un morceau de configuration (`patch`) que le formulaire applique tel quel.

/** @typedef {'error'|'warn'|'info'|'ok'} Level */

import { DATA_MOUNT, DEFAULT_CONTAINER_PORT, PUBLIC_REGISTRIES, describeDockerfile, normalizeContainerPort, normalizeDockerfilePath, registryOf } from './docker-service.mjs'

export const IMAGE_NODE_MAJOR = 22
export const MAX_TEXT_BYTES = 300 * 1024

const norm = (dir) => {
  let value = String(dir ?? '').trim().replace(/\\/g, '/')
  value = value.replace(/^(\.\/)+/, '').replace(/^\/+/, '').replace(/\/+$/, '')
  return value === '.' ? '' : value
}
const joinPath = (base, name) => (base ? `${base}/${name}` : name)
const baseName = (path) => path.slice(path.lastIndexOf('/') + 1)
const dirName = (path) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
const unquote = (value) => String(value ?? '').replace(/^['"`]|['"`]$/g, '')

// ───────────── fichiers dont le contenu est utile ─────────────

const PROJECT_TEXTS = [
  'package.json', 'requirements.txt', 'pyproject.toml', 'Pipfile', '.nvmrc', '.node-version', '.python-version', '.yarnrc.yml',
  '.env.example', '.env.sample', '.env.template',
  'nuxt.config.ts', 'nuxt.config.js', 'nuxt.config.mjs',
  'next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.cjs',
  'vite.config.ts', 'vite.config.js', 'vite.config.mjs', 'vite.config.mts', 'vite.config.cjs',
  'astro.config.mjs', 'astro.config.ts', 'astro.config.js',
  'svelte.config.js', 'svelte.config.ts', 'angular.json',
  'Dockerfile', '.dockerignore',
]
const REPO_TEXTS = ['package.json', '.gitattributes']
const NODE_ENTRIES = ['server.js', 'index.js', 'app.js', 'main.js', 'server.mjs', 'index.mjs', 'src/index.js', 'src/server.js', 'src/app.js', 'dist/index.js', 'build/index.js']
const PY_ENTRIES = ['main.py', 'app.py', 'server.py', 'api.py', 'app/main.py', 'src/main.py', 'api/index.py']

/**
 * Fichiers à lire pour analyser le projet, parmi `paths`, et pas encore dans `loaded`.
 * À appeler en boucle (le résultat dépend de ce qui est déjà chargé) jusqu'à obtenir une liste vide.
 * @param {string[]} paths  tous les fichiers du projet (chemins relatifs à la racine du dépôt ou du dossier déposé)
 * @param {{ rootDirectory?: string, dockerfile?: string }} config
 * @param {Record<string, string>} loaded
 * @param {Record<string, number>} [sizes]
 */
export function wantedTexts(paths, config, loaded = {}, sizes = {}) {
  const set = new Set(paths)
  const base = norm(config.rootDirectory)
  const wanted = []
  const want = (path) => {
    if (set.has(path) && !(path in loaded) && !wanted.includes(path) && (sizes[path] ?? 0) <= MAX_TEXT_BYTES) wanted.push(path)
  }
  for (const name of PROJECT_TEXTS) want(joinPath(base, name))
  for (const name of REPO_TEXTS) want(name)
  // Dockerfile à un autre chemin (runtime Docker)
  const dockerfile = normalizeDockerfilePath(config.dockerfile)
  if (dockerfile) want(joinPath(base, dockerfile))

  // Seconde ronde : le point d'entrée dépend du package.json (ou des fichiers Python) déjà lus
  const pkgText = loaded[joinPath(base, 'package.json')]
  if (pkgText !== undefined) {
    const pkg = parseJson(pkgText)
    const entries = []
    if (typeof pkg?.main === 'string') entries.push(norm(pkg.main))
    const start = String(pkg?.scripts?.start ?? '')
    const file = /\bnode(?:mon)?\s+(?:--[\w-]+(?:=\S+)?\s+)*(\S+\.(?:c|m)?js)\b/.exec(start)
    if (file) entries.push(norm(file[1]))
    entries.push(...NODE_ENTRIES)
    for (const entry of entries) want(joinPath(base, entry))
  }
  if (set.has(joinPath(base, 'requirements.txt')) || set.has(joinPath(base, 'pyproject.toml')) || PY_ENTRIES.some((entry) => set.has(joinPath(base, entry)))) {
    for (const entry of PY_ENTRIES) want(joinPath(base, entry))
  }
  return wanted
}

// ───────────── lecture des formats ─────────────

function parseJson(text) {
  try {
    const value = JSON.parse(text)
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

/** Version majeure d'une plage de dépendance (« ^3.1.0 » → 3), ou null */
function majorOf(range) {
  const match = /(\d+)(?:\.[\dx*]+)?/.exec(String(range ?? ''))
  return match ? Number(match[1]) : null
}

/**
 * Les versions de Node qu'accepte une plage `engines.node` (ou le contenu d'un .nvmrc), sous forme d'intervalles de versions majeures.
 * Renvoie null si la plage n'est pas comprise : dans ce cas aucune alerte n'est levée.
 * @returns {{ ranges: [number, number][], label: string } | null}
 */
export function nodeMajors(input) {
  const raw = String(input ?? '').trim().replace(/^v/i, '')
  if (!raw) return null
  if (/^(lts\/\*|node|stable|latest|\*|x)$/i.test(raw)) return { ranges: [[0, Infinity]], label: raw }
  if (/^lts\//i.test(raw)) return null
  const alternatives = raw.split('||').map((part) => part.trim())
  const ranges = []
  for (const alt of alternatives) {
    let lo = 0
    let hi = Infinity
    const hyphen = /^v?(\d+)(?:\.[\dx*]+)*\s+-\s+v?(\d+)(?:\.[\dx*]+)*$/.exec(alt)
    if (hyphen) {
      lo = Number(hyphen[1])
      hi = Number(hyphen[2])
    } else {
      const tokens = alt.split(/\s+/).filter(Boolean)
      if (!tokens.length) return null
      for (const token of tokens) {
        const match = /^(\^|~|>=|<=|>|<|=)?v?(\d+|x|\*)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?$/.exec(token)
        if (!match) return null
        const [, op = '', major] = match
        if (major === 'x' || major === '*') continue
        const n = Number(major)
        if (op === '>=' || op === '>') lo = Math.max(lo, op === '>' && match[3] === undefined ? n + 1 : n)
        else if (op === '<=') hi = Math.min(hi, n)
        else if (op === '<') hi = Math.min(hi, match[3] === undefined || Number(match[3]) === 0 ? n - 1 : n)
        else {
          // ^, ~, = ou version seule : la version majeure est fixée
          lo = Math.max(lo, n)
          hi = Math.min(hi, n)
        }
      }
    }
    ranges.push([lo, hi])
  }
  return { ranges, label: raw }
}

const allows = (majors, major) => majors.ranges.some(([lo, hi]) => major >= lo && major <= hi)

function parseEnvNames(text) {
  const names = new Set()
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line)
    if (match) names.add(match[1])
  }
  return [...names]
}

// Commandes npm / yarn / pnpm qui lancent un script du package.json : [{ pm, script }]
const NPM_BUILTINS = new Set(['install', 'i', 'ci', 'add', 'exec', 'init', 'rebuild', 'audit', 'prune', 'dedupe', 'update', 'cache', 'config', 'link', 'pack', 'publish', 'version', 'ls', 'list', 'outdated', 'view', 'whoami', 'login', 'logout', 'root', 'bin', 'help', 'docs', 'repo', 'fund', 'doctor', 'explain', 'search', 'set', 'get', 'x', 'uninstall', 'remove', 'rm', 'un'])
const YARN_BUILTINS = new Set([...NPM_BUILTINS, 'dlx', 'workspace', 'workspaces', 'global', 'info', 'why', 'upgrade', 'upgrade-interactive', 'run', 'node', 'plugin', 'set', 'unplug', 'bin', 'constraints', 'patch', 'npm', 'cache', 'create', 'import', 'check', 'autoclean', 'licenses', 'generate-lock-entry', 'tag', 'team', 'owner', 'access', 'policies', 'unlink', 'versions'])
export function referencedScripts(command) {
  const found = []
  for (const part of String(command ?? '').split(/&&|\|\||;|\n|\|/)) {
    const words = part.trim().split(/\s+/).filter(Boolean)
    if (words[0] === 'corepack') words.shift()
    const [tool, first, second] = words
    if (!tool) continue
    if (tool === 'npm') {
      if (first === 'run' || first === 'run-script' || first === 'rum' || first === 'urn') {
        const rest = words.slice(2)
        let name = ''
        for (let i = 0; i < rest.length; i++) {
          if (['-w', '--workspace', '--prefix', '-C', '--cwd'].includes(rest[i])) { i++; continue }
          if (!rest[i].startsWith('-')) { name = rest[i]; break }
        }
        if (name) found.push({ pm: 'npm', script: name })
      } else if (first === 'start' || first === 'test' || first === 'stop' || first === 'restart') found.push({ pm: 'npm', script: first, builtin: true })
    } else if (tool === 'yarn' || tool === 'pnpm') {
      if (first === 'run' || first === 'run-script') {
        if (second && !second.startsWith('-')) found.push({ pm: tool, script: second })
      } else if (first && !first.startsWith('-') && !(tool === 'yarn' ? YARN_BUILTINS : NPM_BUILTINS).has(first) && first !== 'dlx') {
        found.push({ pm: tool, script: first })
      }
    }
  }
  return found
}

// ───────────── détection ─────────────

const SERVER_DEPS = ['express', 'fastify', 'koa', '@hapi/hapi', '@nestjs/core', 'restify', 'polka', 'socket.io', 'json-server', '@hono/node-server', 'apollo-server', '@apollo/server', 'graphql-yoga', 'micro']
const NATIVE_BUILD_DEPS = { 'node-sass': 'sass', fibers: 'a version without fibers', grpc: '@grpc/grpc-js' }

/** Cadre de travail d'un projet Node d'après son package.json et ses fichiers de configuration */
function detectNodeFramework(ctx) {
  const { deps, configText } = ctx
  const has = (name) => name in deps
  const major = (name) => majorOf(deps[name])
  if (has('nuxt') || has('nuxt3') || has('@nuxt/core')) {
    const v = has('nuxt3') ? 3 : (major('nuxt') ?? (has('@nuxt/core') ? 2 : 3))
    return { id: 'nuxt', label: `Nuxt ${v}`, version: v }
  }
  if (has('next')) return { id: 'next', label: `Next.js ${major('next') ?? ''}`.trim(), version: major('next') }
  if (has('@sveltejs/kit')) return { id: 'sveltekit', label: 'SvelteKit' }
  if (has('astro')) return { id: 'astro', label: 'Astro' }
  if (has('@react-router/dev') || has('@remix-run/dev') || has('@remix-run/node') || has('@remix-run/serve')) return { id: 'remix', label: 'Remix / React Router' }
  if (has('gatsby')) return { id: 'gatsby', label: 'Gatsby' }
  if (has('@docusaurus/core')) return { id: 'docusaurus', label: 'Docusaurus' }
  if (has('vitepress')) return { id: 'vitepress', label: 'VitePress' }
  if (has('vuepress') || has('@vuepress/core')) return { id: 'vuepress', label: 'VuePress' }
  if (has('@11ty/eleventy')) return { id: 'eleventy', label: 'Eleventy' }
  if (has('@angular/core')) return { id: 'angular', label: 'Angular' }
  if (has('react-scripts')) return { id: 'cra', label: 'Create React App' }
  if (has('@vue/cli-service')) return { id: 'vuecli', label: 'Vue CLI' }
  if (has('vite') || configText('vite')) return { id: 'vite', label: 'Vite' }
  if (has('parcel') || has('parcel-bundler')) return { id: 'parcel', label: 'Parcel' }
  if (SERVER_DEPS.some(has)) return { id: 'server', label: 'Node.js server' }
  return { id: 'node', label: 'Node.js' }
}

const STATIC_PRESET = { nuxt: 'nuxt', next: 'next' }
const presetFor = (framework) => STATIC_PRESET[framework] ?? 'vite'

// ───────────── analyse ─────────────

/**
 * @param {object} snapshot
 * @param {'git'|'upload'} snapshot.source
 * @param {string[]} snapshot.paths   fichiers du projet (chemins relatifs à la racine)
 * @param {Record<string, string>} [snapshot.texts]   contenu des fichiers utiles
 * @param {Record<string, number>} [snapshot.sizes]
 * @param {string[]} [snapshot.symlinks]
 * @param {string[]} [snapshot.submodules]
 * @param {boolean} [snapshot.truncated]  la liste des fichiers est incomplète (très gros dépôt)
 * @param {number} [snapshot.totalBytes]
 * @param {object} [snapshot.repo]
 * @param {object} [snapshot.account]
 * @param {object} config  réglages actuels du formulaire (sans les valeurs des variables d'environnement)
 */
export function analyze(snapshot, config) {
  const findings = []
  const add = (id, level, title, detail = '', fixes = [], extra = {}) => findings.push({ id, level, title, detail, fixes, ...extra })
  const isService = config.type === 'webservice'
  // Web service Docker : l'image est construite depuis le Dockerfile, les règles Node.js et Python ne s'appliquent pas
  const isDocker = isService && config.runtime === 'docker'
  const base = norm(config.rootDirectory)
  const paths = snapshot.paths ?? []
  const pathSet = new Set(paths)
  const texts = snapshot.texts ?? {}
  const sizes = snapshot.sizes ?? {}
  const repo = snapshot.repo
  const account = snapshot.account
  const has = (name) => pathSet.has(joinPath(base, name))
  const hasAny = (...names) => names.some(has)
  const text = (name) => texts[joinPath(base, name)]
  const hasDir = (dir) => {
    const prefix = joinPath(base, dir).replace(/\/+$/, '') + '/'
    return paths.some((path) => path.startsWith(prefix))
  }
  const env = new Set((config.envKeys ?? []).map(String))

  // ── 1. Dépôt GitHub ──
  if (snapshot.source === 'git' && repo) {
    if (!repo.reachable) {
      add('repo.unreachable', 'error', 'Deplay cannot read this repository',
        repo.reason === 'private'
          ? 'The repository is private and your GitHub connection cannot read it. Reconnect GitHub with access to private repositories (Settings), then try again.'
          : `${config.repository} was not found, or your GitHub account has no access to it. Check the name, or reconnect GitHub.`, [], { edit: 0 })
    } else {
      add('repo.reachable', 'ok', 'Repository reachable', `${config.repository}${repo.private ? ' (private)' : ''}`)
      if (repo.empty) {
        add('repo.empty', 'error', 'The repository is empty', 'It has no commit, so there is nothing to build. Push a first commit, then run the check again.', [], { edit: 0 })
      } else if (!repo.branchExists) {
        const branches = (repo.branches ?? []).slice(0, 6)
        const fixes = repo.defaultBranch ? [{ label: `Use “${repo.defaultBranch}”`, patch: { branch: repo.defaultBranch } }] : []
        for (const branch of branches) if (branch !== repo.defaultBranch) fixes.push({ label: `Use “${branch}”`, patch: { branch } })
        add('repo.branch', 'warn', `The branch “${config.branch}” does not exist`,
          `Deplay will deploy the default branch${repo.defaultBranch ? ` (“${repo.defaultBranch}”)` : ''} instead and remember it, but it is better to choose the branch yourself. Branches found: ${branches.join(', ') || 'none'}. The analysis below is based on ${repo.analyzedBranch ? `“${repo.analyzedBranch}”` : 'the default branch'}.`, fixes.slice(0, 4), { edit: 0 })
      } else {
        add('repo.branch', 'ok', `Branch “${config.branch}” exists`, repo.defaultBranch && repo.defaultBranch !== config.branch ? `It is not the default branch (“${repo.defaultBranch}”).` : '')
        if (repo.defaultBranch && repo.defaultBranch !== config.branch) {
          add('repo.not-default-branch', 'info', `You deploy “${config.branch}”, not the default branch`, `The repository’s default branch is “${repo.defaultBranch}”. Make sure this is intended.`,
            [{ label: `Use “${repo.defaultBranch}”`, patch: { branch: repo.defaultBranch } }])
        }
      }
      if (repo.archived) add('repo.archived', 'info', 'The repository is archived', 'Archived repositories are read-only on GitHub: deployments work, but pushes (and automatic deployment) will not happen.')
      if (repo.sizeKb > 300 * 1024) add('repo.large', 'warn', 'The repository is very large', `About ${Math.round(repo.sizeKb / 1024)} MB. Cloning and installing can take several minutes; a build is stopped after 10 minutes per command.`)
    }
  }

  // ── 2. Contenu : vide, trop gros, particularités du dépôt ──
  const analyzable = paths.length > 0 && !(snapshot.source === 'git' && repo && (!repo.reachable || repo.empty))
  if (snapshot.source === 'upload' && !paths.length) add('files.none', 'error', 'No file was added', 'Add at least one file or folder.', [], { edit: 0 })
  if (snapshot.source === 'upload' && snapshot.totalBytes > 200 * 1024 * 1024) add('files.too-large', 'error', 'The upload is larger than 200 MB', 'Remove large files (videos, archives, build folders) and try again.', [], { edit: 0 })
  if (snapshot.truncated) add('repo.truncated', 'info', 'Very large repository: the analysis is partial', 'GitHub returned only part of the file list. Checks that look for a file may miss it.')

  if (analyzable) {
    if (pathSet.has('.gitmodules') || snapshot.submodules?.length) add('repo.submodules', 'warn', 'The repository uses Git submodules', 'Deplay clones the repository without its submodules (shallow clone), so folders they provide will be empty and the build may fail. Vendor those files into the repository instead.')
    if (/filter=lfs/.test(texts['.gitattributes'] ?? '')) add('repo.lfs', 'warn', 'The repository uses Git LFS', 'Large files tracked with Git LFS are not downloaded by the clone: they appear as small pointer files. Assets such as images or fonts would be broken in the published site.')
    if (snapshot.symlinks?.length) add('repo.symlinks', 'warn', `${snapshot.symlinks.length} symbolic link${snapshot.symlinks.length > 1 ? 's' : ''} will be removed`, `For security, Deplay deletes symbolic links before building (${snapshot.symlinks.slice(0, 3).join(', ')}${snapshot.symlinks.length > 3 ? '…' : ''}). Anything that depends on them breaks: replace them with real files.`)
    const committedEnv = paths.filter((path) => /(^|\/)\.env(\.(local|production|development|prod|staging))?$/.test(path) && !path.includes('node_modules/')).slice(0, 4)
    if (committedEnv.length) add('repo.env-committed', 'warn', 'An environment file is committed to the repository', `${committedEnv.join(', ')}: anyone with access to the repository can read it. Remove it from Git, rotate any secret it contains, and enter the values in the Environment variables step instead. Deplay does not read these files.`)
    const nodeModules = paths.some((path) => path.startsWith('node_modules/') || path.includes('/node_modules/'))
    if (nodeModules) add('repo.node-modules', 'warn', '`node_modules` is committed', 'Dependencies are installed at build time. A committed node_modules folder slows the clone and can conflict with the install: add it to .gitignore.')
  }

  // ── 3. Dossier racine ──
  let hasProjectFiles = false
  const projectMarkers = ['package.json', 'index.html', 'requirements.txt', 'pyproject.toml', 'Pipfile', 'manage.py', 'hugo.toml', 'hugo.yaml', 'hugo.json', 'config.toml', '_config.yml', 'Gemfile', 'go.mod', 'composer.json', 'index.php', 'Cargo.toml', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'Dockerfile']
  if (base.split('/').includes('..')) {
    add('root.invalid', 'error', 'The root directory is not valid', 'It must be a folder inside the project (no “..”).', [{ label: 'Use the project root', patch: { rootDirectory: './' } }], { edit: 1 })
  } else if (analyzable) {
    const exists = base === '' || paths.some((path) => path.startsWith(base + '/'))
    const dockerfilePath = normalizeDockerfilePath(config.dockerfile)
    hasProjectFiles = exists && (projectMarkers.some(has) || (isDocker && Boolean(dockerfilePath) && has(dockerfilePath)))
    if (!exists) {
      add('root.missing', 'error', `The folder “${base}” does not exist in the project`, 'The root directory must be a folder of the repository.', [{ label: 'Use the project root', patch: { rootDirectory: './' } }], { edit: 1 })
    } else if (!hasProjectFiles) {
      // Dépôt rangé en sous-dossiers : on cherche où se trouve vraiment le projet
      const candidates = candidateRoots(paths, base)
      const fixes = candidates.slice(0, 4).map((dir) => ({ label: `Use “${dir}”`, patch: { rootDirectory: dir } }))
      add('root.empty', 'error', 'No project found in this folder',
        candidates.length ? `There is no package.json, index.html or requirements.txt in “${base || '/'}”. A project was found in: ${candidates.slice(0, 4).join(', ')}.` : `There is no package.json, index.html, requirements.txt or pyproject.toml in “${base || '/'}”. Deplay does not know what to build.`, fixes, { edit: 1 })
    } else {
      add('root.project', 'ok', 'Project found in the root directory', base ? `“${base}”` : '')
      if (base === '' && snapshot.source === 'git') {
        // Dépôt dont le projet est plus profond (monorepo) alors que la racine a aussi un package.json (workspaces)
        const rootPkg = parseJson(text('package.json') ?? '')
        if (rootPkg?.workspaces) add('root.workspaces', 'info', 'This is a monorepo (workspaces)', 'The root package.json declares workspaces. If the site lives in one of them, set that folder as the root directory.', candidateRoots(paths, '').slice(0, 4).map((dir) => ({ label: `Use “${dir}”`, patch: { rootDirectory: dir } })))
      } else if (base !== '' && snapshot.source === 'git') {
        const rootPkg = parseJson(texts['package.json'] ?? '')
        if (rootPkg?.workspaces && has('package.json')) {
          const up = '../'.repeat(base.split('/').length).replace(/\/$/, '')
          add('root.workspace-install', 'warn', 'The repository root declares workspaces', `Dependencies of a workspace are often installed from the repository root. If the build says a package is missing, install from the root: the command below does that.`,
            [{ label: 'Install from the repository root', patch: { installCommand: `cd ${up} && npm install` } }], { edit: 1 })
        }
      }
    }
  }

  // ── 4. Détection du projet ──
  const ctx = analyzable && hasProjectFiles ? buildContext({ base, paths, pathSet, texts, has, text, hasDir, hasAny, isService, isDocker, config }) : null
  const detected = ctx ? ctx.detected : { stack: 'unknown', label: 'Unknown', packageManager: null }

  if (ctx && isDocker) {
    checkType(ctx, add)
    checkDocker(ctx, env, add)
    checkEnv(ctx, env, add)
  } else if (ctx) {
    checkType(ctx, add)
    checkCommands(ctx, add)
    checkNode(ctx, add)
    checkEnv(ctx, env, add)
    if (isService) checkService(ctx, add)
    else {
      checkWebsite(ctx, add)
      // Un serveur Node déposé comme site : les problèmes de code qui le feraient échouer en service sont signalés tout de suite
      if (findings.some((item) => item.id === 'type.node-server')) checkServerPort(ctx, add, recommended_start(ctx))
    }
  }

  // ── 5. Compte, nom, limites ──
  checkAccount({ account, config, snapshot, isService }, add)

  // ── 6. Réglages recommandés ──
  const recommended = ctx ? ctx.recommended : null
  const changes = recommended ? diffSettings(config, recommended, ctx?.scripts) : []

  // Une erreur « mauvais type de projet » explique les autres : son correctif remplace tout le réglage
  if (findings.some((item) => item.level === 'error' && (item.id.startsWith('type.') || item.id.startsWith('stack.')))) {
    for (let i = findings.length - 1; i >= 0; i--) if (/^(cmd\.build|output\.|build\.)/.test(findings[i].id)) findings.splice(i, 1)
  }
  const summary = {
    errors: findings.filter((item) => item.level === 'error').length,
    warnings: findings.filter((item) => item.level === 'warn').length,
    infos: findings.filter((item) => item.level === 'info').length,
    passed: findings.filter((item) => item.level === 'ok').length,
  }
  const order = { error: 0, warn: 1, info: 2, ok: 3 }
  findings.sort((a, b) => order[a.level] - order[b.level])
  return { ok: summary.errors === 0, summary, findings, detected, recommended, changes, partial: Boolean(snapshot.truncated) }
}

/** Dossiers qui ressemblent à la racine d'un projet (package.json, index.html, requirements.txt), les plus proches de la racine d'abord */
export function candidateRoots(paths, within = '') {
  const prefix = within ? within + '/' : ''
  const found = new Set()
  for (const path of paths) {
    if (!path.startsWith(prefix)) continue
    if (path.includes('node_modules/') || path.includes('/.') || path.startsWith('.')) continue
    const name = baseName(path)
    if (!['package.json', 'index.html', 'requirements.txt', 'pyproject.toml'].includes(name)) continue
    const dir = dirName(path)
    if (dir === within) continue
    if (dir.split('/').length - (within ? within.split('/').length : 0) > 3) continue
    found.add(dir)
  }
  // Un dossier qui en contient un autre est écarté au profit du plus profond seulement si c'est le seul : on garde les plus courts
  return [...found].sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b))
}

function buildContext(input) {
  const { base, paths, pathSet, texts, has, text, hasDir, hasAny, isService, isDocker = false, config } = input
  const pkgText = text('package.json')
  const pkg = pkgText !== undefined ? parseJson(pkgText) : null
  const pkgBroken = pkgText !== undefined && !pkg
  const deps = { ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) }
  const scripts = pkg?.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {}
  const configText = (tool) => {
    const names = { nuxt: ['nuxt.config.ts', 'nuxt.config.js', 'nuxt.config.mjs'], next: ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.cjs'], vite: ['vite.config.ts', 'vite.config.js', 'vite.config.mjs', 'vite.config.mts', 'vite.config.cjs'], astro: ['astro.config.mjs', 'astro.config.ts', 'astro.config.js'], svelte: ['svelte.config.js', 'svelte.config.ts'] }[tool] ?? []
    for (const name of names) if (text(name) !== undefined) return text(name)
    return names.some(has) ? '' : null
  }

  // Gestionnaire de paquets : champ packageManager, sinon fichier de verrouillage
  let pm = null
  const declared = String(pkg?.packageManager ?? '')
  if (/^pnpm@/.test(declared)) pm = 'pnpm'
  else if (/^yarn@/.test(declared)) pm = Number(declared.slice(5).split('.')[0]) >= 2 ? 'yarn-berry' : 'yarn'
  else if (/^bun@/.test(declared)) pm = 'bun'
  else if (has('pnpm-lock.yaml')) pm = 'pnpm'
  else if (has('yarn.lock')) pm = has('.yarnrc.yml') ? 'yarn-berry' : 'yarn'
  else if (hasAny('bun.lockb', 'bun.lock')) pm = 'bun'
  else if (hasAny('package-lock.json', 'npm-shrinkwrap.json')) pm = 'npm'
  else if (pkg) pm = 'npm'

  const isNode = Boolean(pkg || pkgBroken)
  const isPython = hasAny('requirements.txt', 'pyproject.toml', 'Pipfile', 'manage.py') && !isNode
  const framework = isNode ? detectNodeFramework({ deps, configText }) : null
  const otherStack = !isNode && !isPython ? detectOtherStack(has, hasAny) : null
  const hasIndexHtml = has('index.html')

  const runScript = (name) => {
    if (pm === 'yarn') return `yarn ${name}`
    if (pm === 'yarn-berry') return `corepack yarn ${name}`
    if (pm === 'pnpm') return `corepack pnpm run ${name}`
    return `npm run ${name}`
  }
  const installFor = () => {
    if (pm === 'yarn') return 'yarn install --frozen-lockfile'
    if (pm === 'yarn-berry') return 'corepack yarn install --immutable'
    if (pm === 'pnpm') return 'corepack pnpm install --frozen-lockfile'
    return 'npm install'
  }

  const stack = isNode ? framework.id : isPython ? 'python' : (otherStack?.id ?? (hasIndexHtml ? 'static' : 'unknown'))
  const detected = {
    stack,
    label: isNode ? framework.label : isPython ? 'Python' : (otherStack?.label ?? (hasIndexHtml ? 'Static HTML' : 'Unknown')),
    packageManager: pm ? ({ 'yarn-berry': 'Yarn (Berry)', yarn: 'Yarn', pnpm: 'pnpm', npm: 'npm', bun: 'Bun' }[pm]) : null,
    node: isNode ? { image: IMAGE_NODE_MAJOR, engines: typeof pkg?.engines?.node === 'string' ? pkg.engines.node : null } : null,
  }

  const dockerfile = normalizeDockerfilePath(config.dockerfile) ?? 'Dockerfile'
  const hasDockerfile = has(dockerfile) || has('Dockerfile')
  const ctx = { base, paths, pathSet, texts, has, text, hasDir, hasAny, isService, isDocker, config, pkg, pkgBroken, deps, scripts, pm, isNode, isPython, framework, otherStack, hasIndexHtml, detected, configText, runScript, installFor, dockerfile, hasDockerfile }
  ctx.recommended = recommend(ctx)
  return ctx
}

function detectOtherStack(has, hasAny) {
  if (hasAny('Gemfile') || has('_config.yml')) return { id: 'ruby', label: 'Ruby / Jekyll' }
  if (hasAny('hugo.toml', 'hugo.yaml', 'hugo.json') || (has('config.toml') && has('content/_index.md'))) return { id: 'hugo', label: 'Hugo' }
  if (has('go.mod')) return { id: 'go', label: 'Go' }
  if (has('composer.json') || has('index.php')) return { id: 'php', label: 'PHP' }
  if (hasAny('Cargo.toml')) return { id: 'rust', label: 'Rust' }
  if (hasAny('pom.xml', 'build.gradle', 'build.gradle.kts')) return { id: 'java', label: 'Java' }
  if (hasAny('Dockerfile')) return { id: 'docker', label: 'Dockerfile' }
  return null
}

/** Réglages que Deplay recommande pour ce projet (null pour les champs qu'il ne sait pas déduire) */
function recommend(ctx) {
  const { framework, isNode, isPython, isService, scripts, pm, runScript, installFor, has, text, hasIndexHtml, configText, deps, base } = ctx
  const out = { type: isService ? 'webservice' : 'website' }

  // Runtime Docker choisi : les commandes sont celles du Dockerfile
  if (ctx.isDocker) return dockerRecommendation(ctx)

  if (isNode) {
    out.runtime = 'node'
    out.installCommand = installFor()
    const buildScript = scripts.build ? runScript('build') : ''
    const id = framework.id
    const server = isServerProject(ctx)
    if (server.kind === 'server' && !server.canExport) out.type = 'webservice'
    if (out.type === 'webservice') {
      out.runtime = 'node'
      out.preset = 'vite'
      out.outputDirectory = '.'
      const sv = nodeServiceCommands(ctx)
      out.buildCommand = sv.build
      out.startCommand = sv.start
      return out
    }
    // Site statique
    out.startCommand = ''
    if (id === 'nuxt') {
      out.preset = 'nuxt'
      out.buildCommand = scripts.generate ? runScript('generate') : 'npx nuxt generate'
      out.outputDirectory = framework.version && framework.version < 3 ? 'dist' : '.output/public'
    } else if (id === 'next') {
      out.preset = 'next'
      out.buildCommand = buildScript || 'npx next build'
      out.outputDirectory = 'out'
    } else if (id === 'vite') {
      out.preset = 'vite'
      out.buildCommand = buildScript || 'npx vite build'
      out.outputDirectory = viteOutDir(configText('vite')) ?? 'dist'
    } else if (id === 'cra') {
      out.preset = 'vite'; out.buildCommand = buildScript || 'npx react-scripts build'; out.outputDirectory = 'build'
    } else if (id === 'sveltekit') {
      out.preset = 'vite'; out.buildCommand = buildScript || 'npx vite build'; out.outputDirectory = 'build'
    } else if (id === 'astro') {
      out.preset = 'vite'; out.buildCommand = buildScript || 'npx astro build'; out.outputDirectory = astroOutDir(configText('astro')) ?? 'dist'
    } else if (id === 'gatsby') {
      out.preset = 'vite'; out.buildCommand = buildScript || 'npx gatsby build'; out.outputDirectory = 'public'
    } else if (id === 'docusaurus') {
      out.preset = 'vite'; out.buildCommand = buildScript || 'npx docusaurus build'; out.outputDirectory = 'build'
    } else if (id === 'vitepress') {
      const script = Object.values(scripts).find((value) => /vitepress\s+build/.test(String(value))) ?? ''
      const dir = /vitepress\s+build\s+([^\s&|;]+)/.exec(script)?.[1] ?? '.'
      out.preset = 'vite'
      out.buildCommand = scripts['docs:build'] ? runScript('docs:build') : buildScript || 'npx vitepress build'
      out.outputDirectory = `${norm(dir) ? norm(dir) + '/' : ''}.vitepress/dist`
    } else if (id === 'eleventy') {
      out.preset = 'vite'; out.buildCommand = buildScript || 'npx @11ty/eleventy'; out.outputDirectory = '_site'
    } else if (id === 'vuecli' || id === 'parcel') {
      out.preset = 'vite'; out.buildCommand = buildScript || ''; out.outputDirectory = 'dist'
    } else if (id === 'angular') {
      out.preset = 'vite'; out.buildCommand = buildScript || 'npx ng build'; out.outputDirectory = angularOutDir(text('angular.json')) ?? 'dist'
    } else if (buildScript) {
      // Outil de build inconnu : on garde le script et on ne devine pas le dossier de sortie
      out.preset = 'vite'; out.buildCommand = buildScript; out.outputDirectory = guessOutDirFromScript(scripts.build) ?? null
    } else if (hasIndexHtml) {
      out.preset = 'static'; out.installCommand = ''; out.buildCommand = ''; out.outputDirectory = '.'
    } else {
      // Aucun build : un dossier déjà construit (docs, dist…) peut être publié tel quel
      const built = ['dist', 'build', 'public', 'docs', 'www', 'site', 'out', '_site'].find((dir) => ctx.pathSet.has(joinPath(base, `${dir}/index.html`)))
      if (built) { out.preset = 'static'; out.installCommand = ''; out.buildCommand = ''; out.outputDirectory = built }
      else { out.preset = null; out.buildCommand = null; out.outputDirectory = null }
    }
    if (out.buildCommand === undefined) out.buildCommand = null
    return out
  }

  if (isPython) {
    out.type = 'webservice'
    out.runtime = 'python'
    out.preset = 'vite'
    out.outputDirectory = '.'
    const py = pythonCommands(ctx)
    out.installCommand = py.install
    out.buildCommand = ''
    out.startCommand = py.start
    return out
  }

  if (hasIndexHtml) {
    out.type = 'website'
    out.preset = 'static'
    out.installCommand = ''
    out.buildCommand = ''
    out.outputDirectory = '.'
    out.startCommand = ''
    return out
  }
  // Ni Node.js ni Python ni site statique, mais un Dockerfile (Go, PHP, Java, Rust…) : web service Docker
  if (ctx.hasDockerfile) return dockerRecommendation(ctx)
  return null
}

function dockerRecommendation(ctx) {
  return { type: 'webservice', runtime: 'docker', preset: 'vite', installCommand: '', buildCommand: '', outputDirectory: '.', startCommand: ctx.isDocker ? String(ctx.config.startCommand ?? '') : '' }
}

// Correctif « déployer avec Docker » : web service, runtime Docker, Dockerfile trouvé
function dockerFix(ctx) {
  const dockerfile = ctx.has(ctx.dockerfile) ? ctx.dockerfile : 'Dockerfile'
  return { label: 'Deploy it with its Dockerfile', patch: { type: 'webservice', runtime: 'docker', dockerfile, installCommand: '', buildCommand: '', outputDirectory: '.', startCommand: '' } }
}

function viteOutDir(source) {
  if (!source) return null
  const match = /build\s*:\s*\{[^}]*?outDir\s*:\s*(['"`])([^'"`]+)\1/s.exec(source) ?? /outDir\s*:\s*(['"`])([^'"`]+)\1/.exec(source)
  return match ? norm(match[2]) : null
}
function astroOutDir(source) {
  const match = source ? /outDir\s*:\s*(['"`])([^'"`]+)\1/.exec(source) : null
  return match ? norm(match[2]) : null
}
function angularOutDir(source) {
  const json = source ? parseJson(source) : null
  const projects = json?.projects ? Object.values(json.projects) : []
  const build = projects[0]?.architect?.build ?? projects[0]?.targets?.build
  if (!build) return null
  const outputPath = build.options?.outputPath
  const application = /:application$/.test(String(build.builder ?? ''))
  if (typeof outputPath === 'string') return norm(outputPath) + (application ? '/browser' : '')
  if (outputPath && typeof outputPath === 'object') return norm(outputPath.base ?? 'dist') + (outputPath.browser === '' ? '' : `/${norm(outputPath.browser ?? 'browser')}`)
  return null
}
function guessOutDirFromScript(script) {
  const text = String(script ?? '')
  if (/\bwebpack\b|\brollup\b|\bparcel\b|\besbuild\b|\bvite\b/.test(text)) return /--outdir[= ]+(\S+)|--out-dir[= ]+(\S+)|-d\s+(\S+)/i.exec(text)?.slice(1).find(Boolean) ?? 'dist'
  return null
}

/** Ce projet Node est-il un serveur ? `canExport` : un cadre de travail qui peut aussi produire un site statique */
function isServerProject(ctx) {
  const { framework, deps, scripts, pkg, config, texts, base } = ctx
  const id = framework.id
  const cfg = (tool) => ctx.configText(tool) ?? ''
  if (id === 'next') {
    const exported = /output\s*:\s*['"`]export['"`]/.test(cfg('next')) || /\bnext export\b/.test(Object.values(scripts).join(' '))
    return { kind: exported ? 'static' : 'server', canExport: true }
  }
  if (id === 'nuxt') return { kind: 'static', canExport: true }
  if (id === 'sveltekit') return { kind: 'adapter-static' in deps || '@sveltejs/adapter-static' in deps ? 'static' : 'server', canExport: true }
  if (id === 'astro') return { kind: /output\s*:\s*['"`](server|hybrid)['"`]/.test(cfg('astro')) ? 'server' : 'static', canExport: true }
  if (id === 'remix') return { kind: 'server', canExport: false }
  if ((id === 'server' || id === 'node') && ctx.hasIndexHtml && !scripts.build) return { kind: 'static', canExport: false }
  if (id === 'server') return { kind: scripts.build && !('start' in scripts) ? 'static' : 'server', canExport: false }
  if (id === 'node') {
    const hasStart = typeof scripts.start === 'string' && scripts.start.trim() !== ''
    const entry = NODE_ENTRIES.some((name) => ctx.has(name))
    if (!scripts.build && (hasStart || entry || pkg?.main)) return { kind: 'server', canExport: false }
    return { kind: scripts.build ? 'static' : 'server', canExport: false }
  }
  // Autres cadres : sorties statiques
  void config; void texts; void base
  return { kind: 'static', canExport: false }
}

function nodeServiceCommands(ctx) {
  const { framework, scripts, runScript, deps, pkg, has, base } = ctx
  const id = framework.id
  let build = ''
  let start = ''
  if (id === 'next') { build = scripts.build ? runScript('build') : 'npx next build'; start = 'npx next start -p $PORT' }
  else if (id === 'nuxt') { build = scripts.build ? runScript('build') : 'npx nuxt build'; start = 'node .output/server/index.mjs' }
  else if (id === 'sveltekit') { build = scripts.build ? runScript('build') : 'npx vite build'; start = 'node build' }
  else if (id === 'astro') { build = scripts.build ? runScript('build') : 'npx astro build'; start = 'node ./dist/server/entry.mjs' }
  else if (id === 'remix') { build = scripts.build ? runScript('build') : ''; start = scripts.start ? 'npm start' : 'npx remix-serve ./build/server/index.js' }
  else {
    if (scripts.build && /\b(tsc|nest build|webpack|esbuild|babel|tsup)\b/.test(`${scripts.build}`) && /\b(dist|build)\//.test(`${scripts.start ?? ''}${pkg?.main ?? ''}`)) build = runScript('build')
    if (typeof scripts.start === 'string' && scripts.start.trim()) start = ctx.pm === 'yarn' || ctx.pm === 'yarn-berry' || ctx.pm === 'pnpm' ? runScript('start') : 'npm start'
    else if (typeof pkg?.main === 'string' && has(norm(pkg.main))) start = `node ${norm(pkg.main)}`
    else {
      const entry = NODE_ENTRIES.find((name) => ctx.pathSet.has(joinPath(base, name)))
      start = entry ? `node ${entry}` : ''
    }
    void deps
  }
  return { build, start }
}

function pythonCommands(ctx) {
  const { has, text, base } = ctx
  const requirements = String(text('requirements.txt') ?? '').toLowerCase()
  const pyproject = String(text('pyproject.toml') ?? '').toLowerCase()
  const libs = requirements + '\n' + pyproject
  const install = has('requirements.txt') ? 'pip install -r requirements.txt' : has('pyproject.toml') ? 'pip install .' : 'pip install -r requirements.txt'
  const entry = PY_ENTRIES.find((name) => ctx.pathSet.has(joinPath(base, name)))
  const module = entry ? entry.replace(/\.py$/, '').replace(/\//g, '.') : 'main'
  let start = ''
  if (/\bfastapi\b|\bstarlette\b/.test(libs)) start = `python -m uvicorn ${module}:app --host 0.0.0.0 --port $PORT`
  else if (/\bflask\b/.test(libs)) start = /\bgunicorn\b/.test(libs) ? `python -m gunicorn ${module}:app -b 0.0.0.0:$PORT` : `python -m flask --app ${module} run --host 0.0.0.0 --port $PORT`
  else if (has('manage.py') || /\bdjango\b/.test(libs)) start = /\bgunicorn\b/.test(libs) ? `python -m gunicorn ${djangoProject(ctx) ?? 'config'}.wsgi -b 0.0.0.0:$PORT` : 'python manage.py runserver 0.0.0.0:$PORT'
  else if (entry) start = `python ${entry}`
  return { install, start, libs, module, entry }
}
function djangoProject(ctx) {
  const wsgi = ctx.paths.find((path) => path.startsWith(ctx.base ? ctx.base + '/' : '') && /^[^/]+\/wsgi\.py$/.test(path.slice(ctx.base ? ctx.base.length + 1 : 0)))
  return wsgi ? dirName(wsgi).split('/').pop() : null
}

// ───────────── contrôles ─────────────

/** Le type choisi (site ou web service) correspond-il à ce que contient le projet ? */
function checkType(ctx, add) {
  const { config, isNode, isPython, framework, otherStack, hasIndexHtml, scripts, isService, recommended } = ctx
  const asService = isService ? recommended : withType(ctx, 'webservice')
  const serviceFix = asService && asService.startCommand ? { label: 'Deploy it as a web service', patch: { ...pickSettings(asService, ['runtime', 'preset', 'installCommand', 'buildCommand', 'outputDirectory', 'startCommand']), type: 'webservice' } } : null

  if (!isService) {
    if (isPython) {
      add('type.python-website', hasIndexHtml ? 'warn' : 'error', 'This is a Python project, but you chose a website', `Websites are static files and are built with Node.js: Python code does not run. ${hasIndexHtml ? 'If the site is plain HTML, ignore this.' : 'A Python app runs as a web service.'}`, serviceFix ? [serviceFix] : [], { edit: 1 })
      if (!hasIndexHtml) return
    }
    if (otherStack && !hasIndexHtml && !isNode) {
      if (ctx.hasDockerfile) {
        add('stack.docker-website', 'error', `This ${otherStack.id === 'docker' ? 'project' : `${otherStack.label} project`} builds with a Dockerfile`, 'A website is a folder of static files. Deploy it as a web service with the Docker runtime: Deplay builds the Dockerfile and runs the container.', [dockerFix(ctx)], { edit: 1 })
        return
      }
      const unsupported = {
        hugo: 'Hugo is not installed in the build image. Build the site on your computer (hugo) and upload the generated “public” folder as static files.',
        ruby: 'Ruby / Jekyll is not installed in the build image. Build the site on your computer and upload the generated “_site” folder as static files.',
        go: 'Go is not available in the build image.', php: 'PHP is not available in the build image.', rust: 'Rust is not available in the build image.', java: 'Java is not available in the build image.',
      }[otherStack.id]
      add('stack.unsupported', 'error', `${otherStack.label} projects are not supported as websites`, `${unsupported} Supported: static HTML and Node.js builds (Nuxt, Next.js static export, Vite, Astro, …). To run it as a server, add a Dockerfile and deploy it as a Docker web service.`, [], { edit: 0 })
      return
    }
    if (isNode) {
      const server = isServerProject(ctx)
      if (framework.id === 'next' && server.kind === 'server') {
        add('type.next-server', 'error', 'Next.js builds a server app by default; websites are static', 'Without `output: \'export\'` in next.config, `next build` produces a server, and Deplay websites only serve static files.',
          serviceFix ? [serviceFix] : [{ label: 'Deploy it as a web service', patch: { type: 'webservice' } }], { edit: 1 })
        return
      }
      if (framework.id === 'sveltekit' && server.kind === 'server') {
        add('type.sveltekit-server', 'error', 'SvelteKit needs the static adapter for a website', 'Install `@sveltejs/adapter-static` and use it in svelte.config.js to generate static files. With adapter-node, deploy it as a web service instead.',
          serviceFix ? [serviceFix] : [], { edit: 1 })
        return
      }
      if (framework.id === 'astro' && server.kind === 'server') {
        add('type.astro-server', 'error', 'Astro is configured for server rendering', 'astro.config has `output: \'server\'`: it needs an adapter and a running server. Use `output: \'static\'` for a website, or deploy it as a web service with the Node adapter.', serviceFix ? [serviceFix] : [], { edit: 1 })
        return
      }
      if (framework.id === 'remix') {
        add('type.remix', 'warn', 'Remix / React Router runs a server', 'Unless it is built as a single-page app (`ssr: false`), it needs a running server: deploy it as a web service.', serviceFix ? [serviceFix] : [], { edit: 1 })
      }
      if (server.kind === 'server' && !scripts.build && framework.id !== 'next') {
        add('type.node-server', 'error', 'This looks like a Node.js server, not a static site', `It has no \`build\` script and ${typeof scripts.start === 'string' ? 'a `start` script' : 'a server entry file'}. Deploying it as a website fails with “Missing script: build”. Run it as a web service instead.`, serviceFix ? [serviceFix] : [], { edit: 1 })
        return
      }
      if (framework.id === 'server' && scripts.build && typeof scripts.start === 'string' && !hasIndexHtml) {
        add('type.node-server-built', 'warn', 'This looks like a Node.js server', 'It declares a server framework and a start script. A website only serves the files of the output directory: check that this project really produces static files.', serviceFix ? [serviceFix] : [], { edit: 1 })
      }
      if (framework.id === 'nuxt') {
        const apiRoutes = ctx.hasDir('server/api') || ctx.hasDir('server/routes') || ctx.hasDir('server/middleware')
        if (apiRoutes) add('type.nuxt-server-routes', 'warn', 'This Nuxt app has server routes', 'A website serves the pages generated by `nuxt generate`; the code in the server/ folder will not run. If you need it, deploy as a web service.', serviceFix ? [serviceFix] : [], { edit: 1 })
      }
    }
    return
  }

  // Web service Docker : le Dockerfile est vérifié à part (checkDocker)
  if (ctx.isDocker) return
  // Web service
  if (!isNode && !isPython) {
    if (ctx.hasDockerfile && !(hasIndexHtml && !otherStack)) {
      add('stack.docker-service', 'error', `${otherStack ? `${otherStack.label} services run` : 'This service runs'} with Docker on Deplay`, 'The Node.js and Python runtimes cannot run it. The project has a Dockerfile: choose the Docker runtime, Deplay builds the image and runs the container.', [dockerFix(ctx)], { edit: 1 })
      return
    }
    if (hasIndexHtml && !otherStack) {
      add('type.static-service', 'info', 'This is a static site: a website is simpler', 'A web service runs a process that uses memory and counts against your limit of web services. Static files are served directly.',
        [{ label: 'Deploy it as a website', patch: { type: 'website', runtime: 'node', preset: 'static', installCommand: '', buildCommand: '', outputDirectory: '.', startCommand: '' } }], { edit: 1 })
    } else if (otherStack) {
      add('stack.unsupported', 'error', `${otherStack.label} services need a Dockerfile`, 'The Node.js and Python runtimes cannot run it. Add a Dockerfile to the project and choose the Docker runtime.', [], { edit: 0 })
    } else {
      add('service.no-code', 'error', 'No Node.js or Python project found', 'A web service needs a package.json (Node.js), a requirements.txt / pyproject.toml (Python), or a Dockerfile (Docker runtime) in the root directory.', [], { edit: 1 })
    }
    return
  }
  // Projet Node.js ou Python qui a aussi un Dockerfile : les deux façons de le déployer sont possibles
  if (ctx.hasDockerfile) {
    add('docker.available', 'info', 'This project has a Dockerfile', `Deplay runs it with its ${isPython ? 'Python' : 'Node.js'} image and your start command. If the app needs system packages or a specific setup from the Dockerfile, deploy it with the Docker runtime instead.`, [dockerFix(ctx)], { edit: 1 })
  }
  if (isPython && config.runtime !== 'python') {
    add('service.runtime', 'error', 'This is a Python project, but the runtime is Node.js', 'The start command would run with Node.js and fail.', [{ label: 'Use the Python runtime', patch: pickSettings(recommended, ['runtime', 'installCommand', 'startCommand']) }], { edit: 1 })
  }
  if (isNode && config.runtime === 'python') {
    add('service.runtime', 'warn', 'This is a Node.js project, but the runtime is Python', 'Dependencies and the start command would run with Python and fail.', [{ label: 'Use the Node.js runtime', patch: pickSettings(recommended, ['runtime', 'installCommand', 'startCommand']) }], { edit: 1 })
  }
  if (isNode) {
    const server = isServerProject(ctx)
    if (framework.id !== 'next' && framework.id !== 'nuxt' && framework.id !== 'sveltekit' && framework.id !== 'astro' && framework.id !== 'remix' && server.kind === 'static' && framework.id !== 'server' && framework.id !== 'node') {
      add('type.static-service', 'info', `${framework.label} builds a static site: a website is simpler`, 'A web service runs a process that uses memory and counts against your limit of web services.',
        [{ label: 'Deploy it as a website', patch: { type: 'website', ...pickSettings(withType(ctx, 'website'), ['preset', 'installCommand', 'buildCommand', 'outputDirectory']), startCommand: '' } }], { edit: 1 })
    }
  }
}

// Recommandation pour l'autre type de projet (utile aux correctifs « déployer comme site »)
function withType(ctx, type) {
  return recommend({ ...ctx, isService: type === 'webservice' })
}

function pickSettings(source, keys) {
  const out = {}
  if (!source) return out
  for (const key of keys) if (source[key] !== undefined && source[key] !== null) out[key] = source[key]
  return out
}

/** Commandes d'installation, de build et de démarrage : existent-elles, sont-elles utilisables dans l'image de build ? */
function checkCommands(ctx, add) {
  const { config, pkg, pkgBroken, scripts, has, isNode, deps, pm, recommended, isService } = ctx
  const install = String(config.installCommand ?? '')
  const build = String(config.buildCommand ?? '')
  const start = String(config.startCommand ?? '')

  if (pkgBroken) add('pkg.invalid', 'error', 'package.json is not valid JSON', 'npm cannot read it, so the install fails. Fix the syntax (a trailing comma or a missing quote, for instance).', [], { edit: 0 })

  const FORBIDDEN = new Set(['sudo', 'apt-get', 'apt', 'apk', 'yum', 'dnf', 'brew', 'systemctl', 'service', 'docker', 'podman'])
  for (const [label, command] of [['Install', install], ['Build', build], ['Start', start]]) {
    let forbidden = ''
    for (const part of String(command).split(/&&|\|\||;|\n|\|/)) {
      const first = part.trim().split(/\s+/).find((word) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) ?? ''
      if (FORBIDDEN.has(first)) { forbidden = first; break }
    }
    if (forbidden) add(`cmd.${label.toLowerCase()}-forbidden`, 'error', `${label} command uses “${forbidden}”`, 'Builds run as an unprivileged user in a read-only container: system packages cannot be installed and containers cannot be started. Use npm or pip packages instead.', [], { edit: 1 })
  }

  if (isNode && pkg) {
    // Scripts appelés par les commandes : existent-ils dans package.json ?
    for (const [label, command] of [['install', install], ['build', build], ['start', start]]) {
      // `cd`, --prefix ou --workspace : les scripts sont ceux d'un autre package.json, qu'on ne lit pas
      if (/(^|[;&|\s])cd\s|--prefix|--workspace|--cwd|\s-w\s|\s-C\s/.test(command)) continue
      for (const ref of referencedScripts(command)) {
        if (ref.builtin && ref.script === 'start') {
          if (!scripts.start && !has('server.js')) add('cmd.start-missing', 'error', '`npm start` has nothing to run', 'package.json has no `start` script and there is no server.js. Add a `start` script, or use `node <file>` as the start command.', startFixes(ctx), { edit: 1 })
          continue
        }
        if (ref.builtin) continue
        if (!(ref.script in scripts)) {
          const fixes = []
          if (label === 'build') {
            if (!isService && recommended?.buildCommand != null && recommended.buildCommand !== build) fixes.push({ label: `Use \`${recommended.buildCommand}\``, patch: pickSettings(recommended, ['buildCommand', 'outputDirectory', 'preset']) })
            if (!fixes.length || !recommended?.buildCommand) fixes.push({ label: 'No build command', patch: { buildCommand: '' } })
          } else if (label === 'start') fixes.push(...startFixes(ctx))
          else fixes.push({ label: 'No install command', patch: { installCommand: '' } })
          add(`cmd.${label}-script`, 'error', `The ${label} command runs “${ref.script}”, which is not in package.json`, `The ${label} step fails with “Missing script: ${ref.script}”. Scripts available: ${Object.keys(scripts).slice(0, 8).join(', ') || 'none'}.`, fixes.slice(0, 3), { edit: 1 })
        }
      }
    }
    // Package manager : le verrouillage ne correspond pas à la commande
    const usesNpm = /^\s*(npm|npx)\b/.test(install) || install.trim() === ''
    if (install.trim() !== '' && (pm === 'pnpm' || pm === 'yarn' || pm === 'yarn-berry') && /^\s*npm\s+(install|i|ci)\b/.test(install)) {
      add('cmd.pm-mismatch', 'warn', `The project uses ${ctx.detected.packageManager}, the install command uses npm`, `npm ignores the ${pm === 'pnpm' ? 'pnpm-lock.yaml' : 'yarn.lock'} file: you may get different dependency versions than on your computer.`,
        [{ label: `Use \`${ctx.installFor()}\``, patch: { installCommand: ctx.installFor() } }], { edit: 1 })
    }
    if (pm === 'bun') add('pm.bun', 'warn', 'Bun is not installed in the build image', 'The install runs with npm and ignores bun.lock. Scripts that call `bun` fail.')
    if (install.trim() === '' && (build.trim() !== '' || (isService && start.trim() !== '')) && Object.keys(deps).length && !ctx.hasDir('node_modules')) {
      add('cmd.no-install', 'error', 'Dependencies are not installed', `package.json lists ${Object.keys(deps).length} dependencies, but the install command is empty: the ${build.trim() ? 'build' : 'start'} fails with “command not found”.`,
        [{ label: `Use \`${ctx.installFor()}\``, patch: { installCommand: ctx.installFor() } }], { edit: 1 })
    }
    void usesNpm
    // Compilateurs absents de l'image
    for (const [name, replacement] of Object.entries(NATIVE_BUILD_DEPS)) {
      if (name in deps) add(`deps.native-${name}`, 'error', `\`${name}\` needs a compiler that the build image does not have`, `It is compiled during install (Python, make and a C++ compiler are missing) and fails. Replace it with ${replacement}.`, [], { edit: 0 })
    }
    if ('puppeteer' in deps || 'playwright' in deps) add('deps.browser', 'warn', 'A headless browser is a build dependency', 'Downloading and running Chromium needs system libraries that the build image does not have. Avoid launching a browser during the build.')
  }
}

function startFixes(ctx) {
  const { scripts, pkg, has, base } = ctx
  const fixes = []
  if (typeof pkg?.main === 'string' && ctx.pathSet.has(joinPath(base, norm(pkg.main)))) fixes.push({ label: `Use \`node ${norm(pkg.main)}\``, patch: { startCommand: `node ${norm(pkg.main)}` } })
  const entry = NODE_ENTRIES.find((name) => has(name))
  if (entry && !fixes.length) fixes.push({ label: `Use \`node ${entry}\``, patch: { startCommand: `node ${entry}` } })
  if (scripts.start && !fixes.length) fixes.push({ label: 'Use `npm start`', patch: { startCommand: 'npm start' } })
  return fixes
}

/** Version de Node demandée par le projet et celle de l'image de build */
function checkNode(ctx, add) {
  const { pkg, text, isNode } = ctx
  if (!isNode || !pkg) return
  const sources = [['engines.node in package.json', pkg.engines?.node], ['.nvmrc', text('.nvmrc')], ['.node-version', text('.node-version')]]
  for (const [source, value] of sources) {
    if (!value) continue
    const majors = nodeMajors(String(value).split('\n')[0])
    if (!majors) continue
    if (allows(majors, IMAGE_NODE_MAJOR)) {
      add('node.version', 'ok', `Node.js ${IMAGE_NODE_MAJOR} satisfies your project`, `${source}: ${majors.label}`)
    } else {
      const tooNew = majors.ranges.every(([lo]) => lo > IMAGE_NODE_MAJOR)
      add('node.version', 'warn', `Your project asks for Node.js ${majors.label}, the build image runs Node.js ${IMAGE_NODE_MAJOR}`,
        `${source} does not include ${IMAGE_NODE_MAJOR}. ${tooNew ? 'npm only warns about this, but the code may rely on newer features.' : 'Older code usually runs on Node 22, but an install can fail on packages that no longer support old versions.'} Widen the range (for example “>=${Math.min(...majors.ranges.map(([lo]) => lo)) || 18}”) if it works with Node ${IMAGE_NODE_MAJOR}.`, [], { edit: 0 })
    }
    return
  }
}

/** Variables d'environnement : celles que le projet attend, et ce qu'il faut savoir sur leur usage */
function checkEnv(ctx, env, add) {
  const { texts, base, isService, config } = ctx
  const declared = new Set()
  for (const name of ['.env.example', '.env.sample', '.env.template']) {
    const content = texts[joinPath(base, name)]
    if (content) for (const key of parseEnvNames(content)) declared.add(key)
  }
  const reserved = new Set(['PATH', 'HOME', 'LANG', 'CI', 'HOSTNAME', 'NODE_OPTIONS', 'LD_PRELOAD', 'LD_LIBRARY_PATH', 'PORT', 'HOST', 'NODE_ENV'])
  const missing = [...declared].filter((key) => !env.has(key) && !reserved.has(key))
  if (missing.length) {
    add('env.missing', 'warn', `${missing.length} variable${missing.length > 1 ? 's' : ''} from .env.example ${missing.length > 1 ? 'are' : 'is'} not set`, `${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '…' : ''}. If the build or the app needs ${missing.length > 1 ? 'them' : 'it'}, add the value${missing.length > 1 ? 's' : ''}; otherwise ignore this.`,
      [{ label: 'Add them (empty)', patch: { envAdd: missing } }], { edit: 2 })
  } else if (declared.size) add('env.declared', 'ok', 'Variables from .env.example are set')
  if ((config.emptyEnvKeys ?? []).length) {
    add('env.empty', 'warn', `${config.emptyEnvKeys.length} variable${config.emptyEnvKeys.length > 1 ? 's have' : ' has'} no value`, `${config.emptyEnvKeys.slice(0, 6).join(', ')}. Empty values are passed as empty strings.`, [], { edit: 2 })
  }
  if (!isService && env.size) add('env.public', 'info', 'Build variables end up in the published files', 'On a website, variables used at build time are written into the generated JavaScript, which anyone can read. Never put a server secret there: use a web service for that.')
  if (ctx.isDocker) {
    if (env.has('PORT')) add('env.reserved', 'warn', 'PORT is set by Deplay', 'The container gets the port that receives the traffic in PORT: your value is replaced.')
  } else if (env.has('PORT') || env.has('HOST') || env.has('NODE_ENV')) add('env.reserved', 'warn', 'PORT, HOST and NODE_ENV are set by Deplay', 'Your values for these variables are replaced when a web service starts.')
}

/** Web service : démarrage, port, sortie */
function checkService(ctx, add) {
  const { config, isNode, isPython, pkg, scripts, text, base, pathSet, has } = ctx
  const start = String(config.startCommand ?? '').trim()
  const build = String(config.buildCommand ?? '').trim()
  if (!start) {
    add('service.no-start', 'error', 'No start command', 'A web service needs the command that starts the server.', ctx.recommended?.startCommand ? [{ label: `Use \`${ctx.recommended.startCommand}\``, patch: { startCommand: ctx.recommended.startCommand } }] : [], { edit: 1 })
    return
  }
  if (isNode && pkg) {
    // Fichier lancé par `node <fichier>`
    const file = /(?:^|[\s;&|])node(?:mon)?\s+(?:--[\w-]+(?:=\S+)?\s+)*(\S+)/.exec(start)
    if (file && !file[1].startsWith('-') && /\.(c|m)?js$/.test(file[1])) {
      const path = joinPath(base, norm(file[1]))
      if (!pathSet.has(path)) {
        const built = /^(\.\/)?(dist|build|\.output|out)\//.test(file[1])
        add('service.start-file', built && !build ? 'warn' : 'error', `${file[1]} does not exist`, built
          ? 'This file is created by a build. Add a build command that produces it, or the service will not start.'
          : `The start command runs “${file[1]}”, but the file is not in the project.`, built && scripts.build ? [{ label: 'Build first: `npm run build`', patch: { buildCommand: ctx.runScript('build') } }] : startFixes(ctx), { edit: 1 })
      }
    }
    if (isDevServer(start) || (/^\s*(npm|yarn|pnpm)\b.*\bstart\b/.test(start) && isDevServer(String(scripts.start ?? '')))) {
      add('service.dev-server', 'warn', 'The start command runs a development server', 'Development servers are slow, use more memory and are not meant to be public. Build the app and start the production server instead.', [], { edit: 1 })
    }
    checkServerPort(ctx, add, start)
  }
  if (isPython) {
    const py = pythonCommands(ctx)
    if (!has('requirements.txt') && !has('pyproject.toml')) add('py.no-requirements', 'warn', 'No requirements.txt or pyproject.toml', 'Without a list of dependencies, nothing is installed: imports of third-party packages fail.', [], { edit: 0 })
    if (/pipenv|Pipfile/i.test(String(config.installCommand)) || (has('Pipfile') && !has('requirements.txt'))) add('py.pipenv', 'warn', 'Pipenv is not supported', 'Export your dependencies to a requirements.txt (`pipenv requirements > requirements.txt`) and commit it.')
    for (const tool of ['uvicorn', 'gunicorn']) {
      if (new RegExp(`-m\\s+${tool}\\b|^\\s*${tool}\\b`).test(start) && !py.libs.includes(tool)) {
        const included = /^\s*-[rc]\s/m.test(String(text('requirements.txt') ?? ''))
        add(`py.${tool}`, included ? 'warn' : 'error', `\`${tool}\` is not in your dependencies`, `The start command uses ${tool}, but requirements.txt does not list it: the service fails with “No module named ${tool}”.`,
          [{ label: `Install ${tool} too`, patch: { installCommand: `${config.installCommand || py.install} ${tool}`.replace(/\s+/g, ' ').trim().replace(/^pip install -r requirements\.txt (\w+)$/, 'pip install -r requirements.txt && pip install $1') } }], { edit: 1 })
      }
    }
    if (!/\$PORT|\$\{PORT\}|--port\s+\d|-b\s+\S*:\d/.test(start) && !/\bmanage\.py runserver\b.*\$PORT/.test(start)) {
      add('service.port', 'warn', 'The start command does not use $PORT', 'Deplay provides the port in $PORT, for example `--port $PORT`.', py.start ? [{ label: `Use \`${py.start}\``, patch: { startCommand: py.start } }] : [], { edit: 1 })
    } else if (/--port\s+\d|-b\s+\S*:\d/.test(start) && !/\$PORT/.test(start)) {
      add('service.port', 'error', 'The start command uses a fixed port', 'Deplay waits for the service on the port in $PORT: a fixed port makes the deployment fail.', py.start ? [{ label: `Use \`${py.start}\``, patch: { startCommand: py.start } }] : [], { edit: 1 })
    }
  }
  void text
}
const texts_has = (ctx, path) => path in ctx.texts

// Arguments que le moteur de build remplit lui-même
const AUTOMATIC_BUILD_ARGS = new Set(['TARGETPLATFORM', 'TARGETOS', 'TARGETARCH', 'TARGETVARIANT', 'BUILDPLATFORM', 'BUILDOS', 'BUILDARCH', 'BUILDVARIANT', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'FTP_PROXY'])

/** Web service Docker : Dockerfile présent et lisible, image de base, port, commande, secrets copiés dans l'image */
function checkDocker(ctx, env, add) {
  const { config, base, pathSet, texts, paths } = ctx
  const file = normalizeDockerfilePath(config.dockerfile)
  if (!file) {
    add('docker.path', 'error', 'The Dockerfile path is not valid', 'Use a path inside the root directory, for example Dockerfile or docker/Dockerfile.prod.', [{ label: 'Use “Dockerfile”', patch: { dockerfile: 'Dockerfile' } }], { edit: 1 })
    return
  }
  const full = joinPath(base, file)
  if (!pathSet.has(full)) {
    const prefix = base ? `${base}/` : ''
    const candidates = paths
      .filter((path) => path.startsWith(prefix) && !path.includes('node_modules/') && /(^|\/)(Dockerfile(\.[\w.-]+)?|[\w.-]+\.[Dd]ockerfile)$/.test(path))
      .map((path) => path.slice(prefix.length))
      .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b))
      .slice(0, 4)
    add('docker.missing', 'error', `No Dockerfile at “${full}”`,
      candidates.length ? `Dockerfiles found in the root directory: ${candidates.join(', ')}.` : 'Add a Dockerfile to the root directory, or deploy the project with the Node.js or Python runtime.',
      candidates.map((path) => ({ label: `Use “${path}”`, patch: { dockerfile: path } })), { edit: 1 })
    return
  }
  const source = texts[full]
  if (source === undefined) {
    add('docker.unread', 'info', 'The Dockerfile was not analysed', 'It is too large to be read here; the build will still use it.')
    return
  }
  const info = describeDockerfile(source)
  add('docker.found', 'ok', 'Dockerfile found', full)
  if (!info.stages.length) {
    add('docker.no-from', 'error', 'The Dockerfile has no FROM instruction', 'A Dockerfile starts from a base image, for example `FROM node:22-slim`.', [], { edit: 0 })
    return
  }

  // Images de base : publiques, d'une version précise, pour ce processeur
  const privateImages = info.baseImages.filter((image) => !PUBLIC_REGISTRIES.includes(registryOf(image)))
  if (privateImages.length) {
    add('docker.registry', 'warn', `The base image ${privateImages[0]} comes from ${registryOf(privateImages[0])}`, 'Deplay pulls images without logging in to a registry: a private image fails with “unauthorized”. Use a public image.')
  }
  const floating = info.baseImages.filter((image) => !image.includes('@') && (!/:[^/]+$/.test(image) || /:latest$/.test(image)))
  if (floating.length) {
    add('docker.latest', 'info', `${floating[0]} has no fixed version`, 'Without a tag, or with :latest, the next build may start from a different version and behave differently. Pin it, for example `node:22-slim`.')
  }
  const foreign = info.platforms.find((platform) => !platform.startsWith('$') && !/^(linux\/)?amd64$/.test(platform))
  if (foreign) {
    add('docker.platform', 'error', `The Dockerfile asks for ${foreign}`, 'The server runs linux/amd64: an image built for another processor does not start. Remove --platform, or use linux/amd64.', [], { edit: 0 })
  }

  // Port du conteneur
  const configured = normalizeContainerPort(config.containerPort)
  const numeric = info.exposed.filter((port) => Number.isInteger(port))
  const portFixes = numeric.slice(0, 3).map((port) => ({ label: `Use port ${port}`, patch: { containerPort: String(port) } }))
  if (configured === undefined) {
    add('docker.port-invalid', 'error', 'The container port is not valid', 'Use a port between 1 and 65535, or leave it empty to use the port of the image.', [{ label: 'Use the port of the image', patch: { containerPort: '' } }], { edit: 1 })
  } else if (configured) {
    if (numeric.length && !numeric.includes(configured)) {
      add('docker.port-mismatch', 'warn', `The image exposes ${numeric.join(', ')}, but traffic goes to port ${configured}`, `If the app listens on ${numeric.length > 1 ? 'one of the exposed ports' : `port ${numeric[0]}`}, the deployment fails with “did not answer HTTP requests”.`, portFixes, { edit: 1 })
    } else add('docker.port', 'ok', `Traffic goes to port ${configured}`, 'Set on the project. The container also gets it in $PORT.')
  } else if (numeric.length === 1) {
    add('docker.port', 'ok', `Traffic goes to port ${numeric[0]}`, 'From EXPOSE in the Dockerfile. The container also gets it in $PORT.')
  } else if (numeric.length > 1) {
    add('docker.port-several', 'warn', `The image exposes several ports (${numeric.join(', ')})`, `Deplay sends traffic to the first one, ${numeric[0]}. Choose the port of the web server.`, portFixes, { edit: 1 })
  } else {
    add('docker.port-default', 'warn', 'The Dockerfile does not expose a port', `Deplay sends traffic to port ${DEFAULT_CONTAINER_PORT} and sets PORT=${DEFAULT_CONTAINER_PORT} in the container. Make the app listen on $PORT, add \`EXPOSE <port>\` to the Dockerfile, or set the container port.`, [], { edit: 1 })
  }

  // Commande de démarrage
  const start = String(config.startCommand ?? '').trim()
  if (start) {
    add('docker.start', 'info', 'The start command replaces the CMD of the image', 'It runs with `sh -c`, so the image needs a shell: distroless and scratch images have none. Leave it empty to use the CMD of the Dockerfile.')
  } else if (!info.cmd && !info.entrypoint) {
    add('docker.no-cmd', 'warn', 'The Dockerfile has no CMD or ENTRYPOINT', 'The container runs the default command of the base image (often `node` or `python` with no script), which does not start your app. Add CMD to the Dockerfile, or set a start command.', [], { edit: 1 })
  }

  // Arguments de build sans valeur
  const missing = [...new Set(info.args.filter((arg) => !arg.hasDefault && !env.has(arg.name) && !AUTOMATIC_BUILD_ARGS.has(arg.name)).map((arg) => arg.name))]
  if (missing.length) {
    add('docker.args', 'info', `${missing.length} build argument${missing.length > 1 ? 's have' : ' has'} no value`, `${missing.slice(0, 6).join(', ')}. Deplay gives the environment variables of the project to the build arguments with the same name: add a variable if the build needs it. Note that build arguments can be read in the image history: do not use them for secrets.`,
      [{ label: 'Add them (empty)', patch: { envAdd: missing } }], { edit: 2 })
  }

  // Dossiers attendus persistants
  if (info.volumes.length) {
    add('docker.volume', 'info', 'VOLUME does not keep data on Deplay', `Files written there are lost when the service restarts or is redeployed. Only ${DATA_MOUNT} is kept: write the files that must stay there.`)
  }

  // Ce que COPY . envoie dans l'image
  if (info.copiesEverything) {
    const ignore = texts[joinPath(base, '.dockerignore')]
    const hasIgnore = pathSet.has(joinPath(base, '.dockerignore'))
    const prefix = base ? `${base}/` : ''
    const envFiles = paths.filter((path) => path.startsWith(prefix) && /(^|\/)\.env(\.[\w-]+)?$/.test(path) && !/\.env\.(example|sample|template)$/.test(path) && !path.includes('node_modules/')).slice(0, 3)
    const ignoresEnv = typeof ignore === 'string' && /^\s*(\*\*\/)?\.env/m.test(ignore)
    if (envFiles.length && !ignoresEnv) {
      add('docker.env-copied', 'warn', 'An environment file would be copied into the image', `${envFiles.join(', ')}: \`COPY .\` puts it in the image, where anyone who gets the image can read it. Add \`.env*\` to a .dockerignore and set the values as environment variables of the project.`)
    } else if (!hasIgnore) {
      add('docker.ignore', 'info', 'No .dockerignore', '`COPY .` sends the whole folder to the build, .git and node_modules included. A .dockerignore makes builds faster and images smaller.')
    }
  }
}


// Commande qui lance un serveur de développement (rechargement à chaud) au lieu de l'application construite
export function isDevServer(command) {
  return String(command ?? '').split(/&&|\|\||;/).some((part) => /^\s*(?:npm run dev|yarn dev|pnpm (?:run )?dev|nodemon\b|next dev\b|nuxt dev\b|nuxi dev\b|ng serve\b|vite(?:\s+(?!build|preview)\S*)?\s*(?:$|--))/.test(part.trim()))
}

/** Un serveur Node doit écouter sur $PORT et sur toutes les interfaces : on le vérifie dans son fichier de démarrage */
const recommended_start = (ctx) => withType(ctx, 'webservice')?.startCommand ?? ''

function checkServerPort(ctx, add, start) {
  const { pkg, base } = ctx
  if (!pkg || !(ctx.framework.id === 'node' || ctx.framework.id === 'server')) return
  const file = /(?:^|[\s;&|])node(?:mon)?\s+(?:--[\w-]+(?:=\S+)?\s+)*(\S+)/.exec(start ?? '')
  const entryFiles = [file?.[1], pkg.main, ...NODE_ENTRIES].filter(Boolean).map((name) => joinPath(base, norm(name)))
  const sourceFile = entryFiles.find((path) => texts_has(ctx, path))
  if (sourceFile) {
    const source = ctx.texts[sourceFile]
    const readsPort = /process\.env\.PORT|process\.env\[['"]PORT['"]\]|\bPORT\b/.test(source)
    const literal = /\.listen\(\s*(\d{2,5})\b/.exec(source)
    if (literal && !readsPort) {
      add('service.port', 'error', `${baseName(sourceFile)} listens on a fixed port (${literal[1]})`, 'Deplay gives each service a port in the PORT environment variable and waits for the service to answer on it. A fixed port makes the deployment fail with “service did not start”. Use `process.env.PORT || ' + literal[1] + '`.', [], { edit: 0 })
    } else if (/\.listen\([^)]*['"](localhost|127\.0\.0\.1)['"]/.test(source)) {
      add('service.host', 'error', `${baseName(sourceFile)} listens on localhost only`, 'Inside the container, a server bound to localhost cannot be reached by Deplay. Listen on 0.0.0.0 (or omit the host).', [], { edit: 0 })
    } else if (readsPort) add('service.port', 'ok', 'The server reads the PORT variable', baseName(sourceFile))
  } else add('service.port-unchecked', 'info', 'Make sure the server listens on $PORT', 'Deplay sets the PORT environment variable (and HOST=0.0.0.0). The deployment waits for the service to answer on that port.')
}

/** Site statique : dossier de sortie et commande de build cohérents */
function checkWebsite(ctx, add) {
  const { config, isNode, framework, scripts, pathSet, base, recommended, pkg } = ctx
  const out = norm(config.outputDirectory)
  const build = String(config.buildCommand ?? '').trim()
  if (out.split('/').includes('..')) add('output.invalid', 'error', 'The output directory is outside the project', '', [], { edit: 1 })

  if (!build) {
    // Sans build, le dossier de sortie est publié tel quel : il doit exister et contenir un index.html
    const prefix = joinPath(base, out).replace(/\/+$/, '')
    const exists = out === '' || pathSet.has(prefix) || ctx.paths.some((path) => path.startsWith(prefix + '/'))
    if (!exists) {
      const fix = recommended?.outputDirectory && recommended.preset === 'static' ? [{ label: `Publish “${recommended.outputDirectory}”`, patch: { outputDirectory: recommended.outputDirectory } }] : []
      add('output.missing', 'error', `The output directory “${out}” does not exist`, 'With no build step, this folder is published as is: the deployment fails with “output directory not found”.', fix, { edit: 1 })
      return
    }
    if (!pathSet.has(joinPath(base, joinPath(out, 'index.html')))) {
      if (!isNode || !Object.keys(ctx.deps).length) add('output.no-index', 'warn', `No index.html in “${out || '.'}”`, 'The site would deploy, but its home page would be empty (404). Add an index.html or publish another folder.', [], { edit: 1 })
    } else add('output.index', 'ok', 'index.html found in the output directory')
  }
  if (!isNode) return
  if (!pkg) return

  // La commande de build produit-elle bien un site statique dans le bon dossier ?
  const expected = recommended?.outputDirectory
  const resolvedBuild = (referencedScripts(build)[0] && scripts[referencedScripts(build)[0].script]) || build
  if (framework.id === 'nuxt' && /\bnuxt(?:i)?\s+build\b|\bnuxt-ts\s+build\b/.test(String(resolvedBuild)) && !/generate/.test(String(resolvedBuild))) {
    add('build.nuxt-build', 'warn', '`nuxt build` creates a server, not a static site', 'Pages are rendered by that server at request time, so the published folder would be incomplete. Use `nuxt generate`.', [{ label: 'Use `npx nuxt generate`', patch: { buildCommand: recommended?.buildCommand ?? 'npx nuxt generate', outputDirectory: expected ?? '.output/public' } }], { edit: 1 })
  }
  if (!build && Object.keys(ctx.deps).length && !(framework.id === 'node' && ctx.hasIndexHtml)) {
    if (recommended?.buildCommand) add('build.empty', 'warn', 'No build command', `This project uses ${framework.label} and normally needs a build step. Without it, the source files are published.`, [{ label: `Use \`${recommended.buildCommand}\``, patch: pickSettings(recommended, ['buildCommand', 'outputDirectory', 'preset']) }], { edit: 1 })
  }
  if (build && expected && out !== expected && framework.id !== 'node') {
    add('output.mismatch', 'warn', `${framework.label} writes to “${expected}”, you publish “${out || '.'}”`, 'If the output directory does not exist after the build, the deployment fails with “output directory not found”; if it is another folder, the site would be wrong.', [{ label: `Publish “${expected}”`, patch: { outputDirectory: expected } }], { edit: 1 })
  } else if (build && expected && out === expected) add('output.ok', 'ok', `Output directory “${out}” matches ${framework.label}`)
  if (build && !expected && !out) add('output.unknown', 'warn', 'The output directory is unknown', 'Check which folder your build tool writes to (dist, build, public, out…).', [], { edit: 1 })
  if (build && out === '.' && framework.id !== 'node') add('output.root', 'warn', 'The whole project would be published', 'The output directory is the project root: source files and configuration would be public. Publish the build folder.', expected ? [{ label: `Publish “${expected}”`, patch: { outputDirectory: expected } }] : [], { edit: 1 })
  if (framework.id === 'next' && isServerProject(ctx).kind === 'static') add('next.images', 'info', 'Static export and next/image', 'If you use `next/image`, set `images: { unoptimized: true }` in next.config, otherwise the export fails.')
  if (framework.id === 'sveltekit' && isServerProject(ctx).kind === 'static') add('svelte.prerender', 'info', 'SvelteKit static adapter', 'Set `export const prerender = true` in the root layout so every page is generated.')
}

/** Nom du projet, limites du compte, pause des builds */
function checkAccount({ account, config, snapshot, isService }, add) {
  if (!account) return
  if (account.buildsPaused) add('platform.paused', 'error', 'Deployments are paused', account.pausedMessage || 'Deployments are paused for maintenance. Try again later.', [])
  if (account.nameReserved) add('name.reserved', 'error', `The name “${config.name}” is reserved`, 'Choose another name.', account.suggestions?.map((name) => ({ label: `Use “${name}”`, patch: { name } })) ?? [], { edit: 1 })
  else if (account.nameTaken) add('name.taken', 'error', `The name “${config.name}” is already taken`, `Project names are unique on the platform: the address is name.${account.siteDomain ?? 'localhost'}.`, account.suggestions?.map((name) => ({ label: `Use “${name}”`, patch: { name } })) ?? [], { edit: 1 })
  else if (config.name) add('name.free', 'ok', `The name “${config.name}” is available`, `${config.name}.${account.siteDomain ?? 'localhost'}`)
  if (isService && account.webServices >= account.webServicesLimit) add('limit.services', 'error', `You already have ${account.webServices} web service${account.webServices > 1 ? 's' : ''} (limit ${account.webServicesLimit})`, 'Delete one, or deploy this project as a website if it is static.', [], {})
  if (snapshot.source === 'upload' && account.storageQuota) {
    const left = account.storageQuota - account.storageUsed
    if ((snapshot.totalBytes ?? 0) > left) add('limit.storage', 'error', 'Not enough storage left for these files', `${Math.round((snapshot.totalBytes ?? 0) / 1048576)} MB to upload, ${Math.max(0, Math.round(left / 1048576))} MB left of ${Math.round(account.storageQuota / 1048576)} MB.`, [], { edit: 0 })
    else add('limit.storage', 'ok', 'Enough storage for these files')
  }
  if (account.buildsRunning > 0) add('limit.queue', 'info', 'Another build of yours is running', 'Your account builds one project at a time: this one waits in the queue and starts when the other finishes.')
}

const SETTING_KEYS = ['type', 'runtime', 'preset', 'installCommand', 'buildCommand', 'outputDirectory', 'startCommand']
const SETTING_LABELS = { type: 'Project type', runtime: 'Runtime', preset: 'Framework', installCommand: 'Install command', buildCommand: 'Build command', outputDirectory: 'Output directory', startCommand: 'Start command' }

/** Écarts entre les réglages actuels et ceux que Deplay recommande, champ par champ */
export function diffSettings(config, recommended, scripts = {}) {
  // Deux commandes qui lancent le même programme ne sont pas une différence (« npx nuxt generate » et le script « generate »)
  const effective = (command) => {
    let value = String(command ?? '').trim()
    const ref = referencedScripts(value)
    if (ref.length === 1 && !ref[0].builtin && typeof scripts[ref[0].script] === 'string' && !/&&|;|\|/.test(value)) value = scripts[ref[0].script]
    return value.replace(/^(npx|corepack pnpm exec|yarn)\s+/, '').replace(/\s+/g, ' ').trim()
  }
  const changes = []
  for (const key of SETTING_KEYS) {
    const to = recommended[key]
    if (to === undefined || to === null) continue
    if (key === 'startCommand' && recommended.type !== 'webservice') continue
    if ((key === 'runtime' || key === 'preset') && recommended.type === 'website' && key === 'runtime') continue
    if (key === 'outputDirectory' && recommended.type === 'webservice') continue
    const from = config[key] ?? ''
    if (String(from).trim() === String(to).trim()) continue
    if (key === 'outputDirectory' && norm(String(from)) === norm(String(to))) continue
    if ((key === 'buildCommand' || key === 'installCommand') && effective(from) === effective(to)) continue
    changes.push({ field: key, label: SETTING_LABELS[key], from: String(from), to: String(to) })
  }
  return changes
}
