import { lstat, readdir, rm, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'

// Les dossiers de stockage de la plateforme et ce qui n'a plus de propriétaire (restes d'une suppression interrompue, d'un ancien essai…).
// Rien n'est supprimé automatiquement ici : l'administrateur voit la liste, puis confirme chaque suppression.
export interface StorageRoots {
  projects: string
  workspaces: string
  buckets: string
  builds: string
  /** Versions conservées pour le retour arrière : un dossier par projet */
  releases: string
  sites: string
  thumbnails: string
  cache: string
}

export function storageRoots(): StorageRoots {
  const base = resolve(projectStorageRoot(), '..')
  return {
    projects: projectStorageRoot(),
    workspaces: workspacesRoot(),
    buckets: bucketsRoot(),
    builds: resolve(process.env.DEPLOY_WORK_DIR ?? join(base, 'builds')),
    releases: resolve(process.env.DEPLOY_RELEASES_DIR ?? join(resolve(process.env.DEPLOY_WORK_DIR ?? join(base, 'builds'), '..'), 'releases')),
    sites: resolve(process.env.DEPLOY_SITES_DIR ?? '/www/wwwroot/deplay-sites'),
    thumbnails: resolve(process.env.THUMBNAILS_DIR ?? join(base, 'thumbnails')),
    cache: resolve(process.env.BUILD_CACHE_DIR ?? join(base, 'cache')),
  }
}

export type OrphanKind = 'project-files' | 'workspace' | 'workspace-home' | 'bucket' | 'build' | 'thumbnail' | 'cache' | 'site'

export interface Orphan {
  kind: OrphanKind
  /** Nom de l'entrée dans son dossier (c'est aussi ce que l'administrateur retape pour confirmer) */
  name: string
  path: string
  bytes: number | null
  modifiedAt: string
  reason: string
}

const safeKey = (value: string) => value.replace(/[^A-Za-z0-9_-]/g, '_')
const DAY_MS = 24 * 60 * 60 * 1000

async function entries(root: string): Promise<{ name: string, path: string, mtimeMs: number, dir: boolean, link: boolean }[]> {
  const names = await readdir(root).catch(() => [] as string[])
  const result = []
  for (const name of names) {
    const path = join(root, name)
    const info = await lstat(path).catch(() => null)
    if (info) result.push({ name, path, mtimeMs: info.mtimeMs, dir: info.isDirectory(), link: info.isSymbolicLink() })
  }
  return result
}

// Cherche les restes : dossiers dont le projet ou le compte n'existe plus
export async function findOrphans(activeBuildDirs: string[] = []): Promise<Orphan[]> {
  const roots = storageRoots()
  const projects = await prisma.project.findMany({ select: { id: true, name: true, ownerId: true, type: true } })
  const names = new Set(projects.map((project) => project.name))
  const ids = new Set(projects.map((project) => project.id))
  const owners = new Set(projects.filter((project) => project.ownerId).map((project) => safeKey(project.ownerId as string)))
  const found: Orphan[] = []

  const add = async (kind: OrphanKind, entry: { name: string, path: string, mtimeMs: number }, reason: string) => {
    found.push({ kind, name: entry.name, path: entry.path, bytes: await folderBytes(entry.path, 5 * 60_000), modifiedAt: new Date(entry.mtimeMs).toISOString(), reason })
  }

  for (const entry of await entries(roots.projects)) {
    // « nom.incoming-… » et « nom.previous-… » sont des restes d'un remplacement interrompu
    const base = entry.name.replace(/\.(incoming|previous)-\d+$/, '')
    if (!names.has(base)) await add('project-files', entry, 'No project has this name.')
    else if (base !== entry.name && Date.now() - entry.mtimeMs > DAY_MS) await add('project-files', entry, 'Left over from an interrupted upload.')
  }

  for (const entry of await entries(roots.workspaces)) {
    if (entry.name === '.home') {
      for (const home of await entries(entry.path)) {
        if (!owners.has(home.name)) await add('workspace-home', home, 'The account owns no project any more.')
      }
      continue
    }
    if (!entry.dir) continue
    const id = entry.name.replace(/\.seeding$/, '')
    if (!ids.has(id)) await add('workspace', entry, 'No project has this identifier.')
  }

  for (const entry of await entries(roots.buckets)) {
    if (entry.name === '.uploads' || !entry.dir) continue
    if (!ids.has(entry.name)) await add('bucket', entry, 'No bucket has this identifier.')
  }

  for (const entry of await entries(roots.builds)) {
    if (!entry.dir || Date.now() - entry.mtimeMs < 3 * 60 * 60_000) continue
    if (activeBuildDirs.some((dir) => dir.startsWith(entry.path))) continue
    await add('build', entry, 'Build folder older than 3 hours, no build is using it.')
  }

  for (const entry of await entries(roots.thumbnails)) {
    const id = entry.name.replace(/\.jpg$/, '')
    if (!ids.has(id)) await add('thumbnail', entry, 'No project has this identifier.')
  }

  for (const entry of await entries(roots.cache)) {
    if (!entry.dir) continue
    if (entry.name.startsWith('project-')) { if (!ids.has(entry.name.slice(8))) await add('cache', entry, 'The project is gone.') }
    else if (!owners.has(entry.name)) await add('cache', entry, 'The account owns no project any more.')
  }

  for (const entry of await entries(roots.sites)) {
    if (!entry.dir || !/^[a-z0-9-]{3,40}$/.test(entry.name)) continue
    if (!names.has(entry.name)) await add('site', entry, 'No project has this name (the worker also removes these).')
  }

  return found
}

// Supprime un reste précédemment listé. Le nom doit correspondre à un reste détecté maintenant : jamais un chemin libre.
export async function removeOrphan(kind: OrphanKind, name: string, activeBuildDirs: string[]): Promise<{ bytes: number | null }> {
  const orphan = (await findOrphans(activeBuildDirs)).find((item) => item.kind === kind && item.name === name)
  if (!orphan) throw createError({ statusCode: 404, statusMessage: 'This is not a leftover (anymore). Refresh the list.' })

  const info = await lstat(orphan.path).catch(() => null)
  if (!info) throw createError({ statusCode: 404, statusMessage: 'Already removed.' })
  // Un lien symbolique est retiré lui-même, sans suivre sa cible
  if (info.isSymbolicLink()) await rm(orphan.path, { force: true })
  else await rm(orphan.path, { recursive: true, force: true })
  return { bytes: orphan.bytes }
}

export async function dirExists(path: string): Promise<boolean> {
  return Boolean((await stat(path).catch(() => null))?.isDirectory())
}
