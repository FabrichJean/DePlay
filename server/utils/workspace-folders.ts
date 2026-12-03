import { lstat, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { RuntimeName } from './runtimes'
import runtimes from '../../config/runtimes.json'

export interface FolderCandidate {
  /** Chemin relatif dans le dossier de travail (« . » pour la racine) */
  path: string
  runtime: RuntimeName
  suggestedName: string
  startCommand: string
  installCommand: string
  buildCommand: string
}

const IGNORED = new Set(['node_modules', '.git', '.deplay'])
const MAX_DEPTH = 2
const MAX_FOLDERS = 30

const isFile = async (path: string) => Boolean((await lstat(path).catch(() => null))?.isFile())

function suggestName(raw: string): string {
  const name = raw.toLowerCase().replace(/^@[^/]+\//, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  return name.length >= 3 ? name : `${name || 'app'}-app`.slice(0, 40)
}

// Reconnaît un dossier qui contient une application (Docker, Node ou Python) et propose les commandes de déploiement.
// Un Dockerfile l'emporte : il décrit lui-même comment construire et lancer l'application.
async function inspect(absolute: string, relative: string): Promise<FolderCandidate | null> {
  if (await isFile(join(absolute, 'Dockerfile'))) {
    return {
      path: relative,
      runtime: 'docker',
      suggestedName: suggestName(relative === '.' ? 'app' : relative.split('/').pop() ?? ''),
      startCommand: '',
      installCommand: '',
      buildCommand: '',
    }
  }
  const packageJson = join(absolute, 'package.json')
  if (await isFile(packageJson)) {
    let manifest: { name?: unknown, main?: unknown, scripts?: Record<string, unknown> } = {}
    try {
      const raw = await readFile(packageJson, 'utf8')
      if (raw.length < 256 * 1024) manifest = JSON.parse(raw)
    } catch { /* un package.json illisible reste proposé avec des commandes par défaut */ }
    const scripts = manifest.scripts && typeof manifest.scripts === 'object' ? manifest.scripts : {}
    let startCommand = runtimes.node.startCommand
    if (typeof scripts.start === 'string') startCommand = 'npm start'
    else if (typeof manifest.main === 'string' && /^[\w./-]+$/.test(manifest.main)) startCommand = `node ${manifest.main}`
    else if (await isFile(join(absolute, 'index.js'))) startCommand = 'node index.js'
    return {
      path: relative,
      runtime: 'node',
      suggestedName: suggestName(typeof manifest.name === 'string' ? manifest.name : relative.split('/').pop() ?? ''),
      startCommand,
      installCommand: runtimes.node.installCommand,
      buildCommand: typeof scripts.build === 'string' ? 'npm run build' : '',
    }
  }

  const requirements = await isFile(join(absolute, 'requirements.txt'))
  const entry = (await isFile(join(absolute, 'main.py'))) ? 'main.py' : (await isFile(join(absolute, 'app.py'))) ? 'app.py' : ''
  if (requirements || entry) {
    return {
      path: relative,
      runtime: 'python',
      suggestedName: suggestName(relative.split('/').pop() ?? ''),
      startCommand: entry ? `python ${entry}` : runtimes.python.startCommand,
      installCommand: requirements ? runtimes.python.installCommand : '',
      buildCommand: '',
    }
  }
  return null
}

// Dossiers du dossier de travail qui ressemblent à une application, la racine comprise
export async function findAppFolders(root: string): Promise<FolderCandidate[]> {
  const found: FolderCandidate[] = []

  async function visit(absolute: string, relative: string, depth: number) {
    if (found.length >= MAX_FOLDERS) return
    const candidate = await inspect(absolute, relative || '.')
    if (candidate) found.push(candidate)
    if (depth >= MAX_DEPTH) return
    const entries = await readdir(absolute, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      // Les liens symboliques ne sont jamais suivis
      if (!entry.isDirectory() || entry.name.startsWith('.') || IGNORED.has(entry.name)) continue
      await visit(join(absolute, entry.name), relative ? `${relative}/${entry.name}` : entry.name, depth + 1)
    }
  }

  await visit(root, '', 0)
  return found
}

// Transforme le chemin demandé par le navigateur en dossier du dossier de travail, en refusant tout ce qui en sortirait
export async function resolveWorkspaceFolder(root: string, folder: unknown): Promise<string> {
  if (typeof folder !== 'string' || folder.length > 200) throw createError({ statusCode: 400, statusMessage: 'Choose a folder.' })
  const segments = folder === '.' || folder === '' ? [] : folder.split('/')
  let current = root
  for (const segment of segments) {
    if (!/^[\w.@ -]+$/.test(segment) || segment === '.' || segment === '..' || IGNORED.has(segment)) {
      throw createError({ statusCode: 400, statusMessage: `Invalid folder: ${folder}` })
    }
    current = join(current, segment)
    const info = await lstat(current).catch(() => null)
    if (!info?.isDirectory()) throw createError({ statusCode: 404, statusMessage: `Folder not found in the workspace: ${folder}` })
  }
  return current
}
