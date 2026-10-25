import { createHash } from 'node:crypto'
import { copyFile, lstat, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { StoredFile } from './project-storage'

export const MAX_WORKSPACE_FILES = 5000
// Toujours exclus : dépendances, historique git et fichiers de liaison de la CLI
const ALWAYS_SKIPPED = new Set(['node_modules', '.git', '.deplay'])
// Dossiers produits par le build de chaque framework, à la racine du projet seulement
const BUILD_OUTPUTS: Record<string, string[]> = {
  nuxt: ['.nuxt', '.output'],
  next: ['.next', 'out'],
  vite: ['dist'],
}

export function skippedAtRoot(preset: string): Set<string> {
  return new Set(BUILD_OUTPUTS[preset] ?? [])
}

interface Listing {
  files: { path: string, size: number, mtimeMs: number }[]
  directories: { path: string, mtimeMs: number }[]
}

// Parcourt un dossier de sources sans suivre les liens symboliques ni entrer dans les dossiers exclus
export async function listSources(root: string, rootSkipped: Set<string>): Promise<Listing> {
  const listing: Listing = { files: [], directories: [] }

  async function walk(dir: string, relative: string) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (ALWAYS_SKIPPED.has(entry.name) || (relative === '' && rootSkipped.has(entry.name))) continue
      const path = join(dir, entry.name)
      const info = await lstat(path)
      if (info.isSymbolicLink()) continue
      const rel = relative ? `${relative}/${entry.name}` : entry.name
      if (info.isDirectory()) {
        listing.directories.push({ path: rel, mtimeMs: info.mtimeMs })
        await walk(path, rel)
      } else if (info.isFile()) {
        if (listing.files.length >= MAX_WORKSPACE_FILES) {
          throw createError({ statusCode: 413, statusMessage: `Too many files (more than ${MAX_WORKSPACE_FILES}) in the workspace` })
        }
        listing.files.push({ path: rel, size: info.size, mtimeMs: info.mtimeMs })
      }
    }
  }

  await walk(root, '')
  return listing
}

// ───────────── suivi de synchronisation ─────────────
// Un petit fichier à côté du dossier de travail (hors de portée du shell) retient l'état des sources
// au moment où le dossier a été copié ou appliqué pour la dernière fois.
interface SyncMeta {
  /** Empreinte des sources du projet à la dernière synchronisation */
  projectHash?: string
  /** Moment (ms) où le dossier de travail était identique au projet */
  syncedAt?: number
}

const metaPath = (projectId: string) => join(workspacesRoot(), `${projectId}.sync.json`)

export async function readSyncMeta(projectId: string): Promise<SyncMeta> {
  try {
    return JSON.parse(await readFile(metaPath(projectId), 'utf8')) as SyncMeta
  } catch {
    return {}
  }
}

export async function writeSyncMeta(projectId: string, patch: SyncMeta): Promise<void> {
  const current = await readSyncMeta(projectId)
  await mkdir(workspacesRoot(), { recursive: true })
  await writeFile(metaPath(projectId), JSON.stringify({ ...current, ...patch }))
}

export async function removeSyncMeta(projectId: string): Promise<void> {
  await rm(metaPath(projectId), { force: true })
}

// Empreinte du contenu des sources d'un projet uploadé. Un nouvel envoi remplace tout le dossier :
// son identité et sa date changent, ce qui sert de clé de cache pour ne pas relire les fichiers à chaque appel.
const hashCache = new Map<string, { key: string, hash: string }>()

export async function projectSourceHash(project: { name: string, preset: string }): Promise<string | null> {
  const root = projectDir(project.name)
  const info = await stat(root).catch(() => null)
  if (!info?.isDirectory()) return null
  const key = `${info.ino}:${info.mtimeMs}:${project.preset}`
  const cached = hashCache.get(project.name)
  if (cached?.key === key) return cached.hash

  const { files } = await listSources(root, skippedAtRoot(project.preset))
  const hash = createHash('sha256')
  for (const file of files.sort((a, b) => (a.path < b.path ? -1 : 1))) {
    hash.update(`${file.path}\0${file.size}\0`)
    hash.update(await readFile(join(root, file.path)))
  }
  const value = hash.digest('hex')
  hashCache.set(project.name, { key, hash: value })
  return value
}

// Le dossier de travail a-t-il été modifié depuis la dernière synchronisation ? Compare les dates des fichiers et des sous-dossiers
// (les ajouts, suppressions et renommages changent la date du dossier). Une suppression à la racine n'est pas détectée.
export async function workspaceModified(project: { id: string, preset: string }, syncedAt: number | undefined): Promise<boolean | null> {
  if (!syncedAt) return null
  try {
    const { files, directories } = await listSources(workspaceDir(project.id), skippedAtRoot(project.preset))
    const threshold = syncedAt + 1000
    return files.some((file) => file.mtimeMs > threshold) || directories.some((dir) => dir.mtimeMs > threshold)
  } catch {
    return null
  }
}

// Rend le dossier de travail identique aux sources du projet (node_modules, .git et .deplay sont conservés)
export async function mirrorProjectIntoWorkspace(project: { id: string, name: string, preset: string }): Promise<number> {
  const source = projectDir(project.name)
  const target = workspaceDir(project.id)
  const rootSkipped = skippedAtRoot(project.preset)
  const wanted = await listSources(source, rootSkipped)
  const wantedFiles = new Set(wanted.files.map((file) => file.path))
  const wantedDirs = new Set(wanted.directories.map((dir) => dir.path))

  // Un lien symbolique posé dans le dossier de travail ne doit jamais rediriger une écriture ou une suppression : on les retire d'abord
  await removeSymlinks(target, rootSkipped)

  // Ce qui n'existe plus dans le projet est supprimé du dossier de travail
  const present = await listSources(target, rootSkipped).catch(() => ({ files: [], directories: [] } as Listing))
  for (const file of present.files) {
    if (!wantedFiles.has(file.path)) await rm(join(target, file.path), { force: true })
  }
  for (const dir of present.directories.sort((a, b) => b.path.length - a.path.length)) {
    if (!wantedDirs.has(dir.path)) await rm(join(target, dir.path), { recursive: true, force: true })
  }
  for (const dir of wanted.directories) await mkdir(join(target, dir.path), { recursive: true })
  for (const file of wanted.files) {
    const destination = join(target, file.path)
    await mkdir(dirname(destination), { recursive: true })
    await rm(destination, { force: true })
    await copyFile(join(source, file.path), destination)
  }
  return wanted.files.length
}

async function removeSymlinks(root: string, rootSkipped: Set<string>) {
  async function walk(dir: string, relative: string) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (ALWAYS_SKIPPED.has(entry.name) || (relative === '' && rootSkipped.has(entry.name))) continue
      const path = join(dir, entry.name)
      if (entry.isSymbolicLink()) await rm(path, { force: true })
      else if (entry.isDirectory()) await walk(path, relative ? `${relative}/${entry.name}` : entry.name)
    }
  }
  await walk(root, '')
}

// Lit les fichiers d'un dossier de sources (même sélection que listSources), avec la limite d'envoi d'un projet
export async function readSourceFiles(root: string, rootSkipped: Set<string>): Promise<{ files: StoredFile[], totalBytes: number }> {
  const { files: listed } = await listSources(root, rootSkipped)
  const files: StoredFile[] = []
  let totalBytes = 0
  for (const file of listed) {
    totalBytes += file.size
    if (totalBytes > MAX_UPLOAD_BYTES) throw createError({ statusCode: 413, statusMessage: 'The folder is larger than 200 MB without node_modules and .git' })
    files.push({ path: file.path, data: await readFile(join(root, file.path)) })
  }
  return { files, totalBytes }
}
