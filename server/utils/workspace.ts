import { dirname, join, resolve } from 'node:path'
import { rm, stat, writeFile } from 'node:fs/promises'

// Dossiers de travail du shell : un dossier par projet, conservé entre les sessions.
// Le serveur de shell (worker/shell-gateway.mjs) les crée et les remplit ; l'application les lit.
export function workspacesRoot(): string {
  const configured = useRuntimeConfig().shellWorkspacesDir
  return configured ? resolve(configured) : join(dirname(projectStorageRoot()), 'workspaces')
}

// Les identifiants de projet sont des cuid : ils ne contiennent ni « / » ni « .. »
export function workspaceDir(projectId: string): string {
  return join(workspacesRoot(), projectId)
}

// Fichier posé par le serveur de shell pendant une session : tant qu'il est récent, le dossier est utilisé
export function sessionLockPath(projectId: string): string {
  return join(workspacesRoot(), `${projectId}.session`)
}

const LOCK_MAX_AGE_MS = 3 * 60 * 60 * 1000

export async function workspaceInUse(projectId: string): Promise<boolean> {
  const info = await stat(sessionLockPath(projectId)).catch(() => null)
  return Boolean(info && Date.now() - info.mtimeMs < LOCK_MAX_AGE_MS)
}

export async function workspaceExists(projectId: string): Promise<boolean> {
  const info = await stat(workspaceDir(projectId)).catch(() => null)
  return Boolean(info?.isDirectory())
}

// Marqueur posé par l'application pendant qu'elle lit ou réécrit le dossier de travail (appliquer, récupérer) :
// le serveur de shell refuse d'ouvrir une session tant qu'il existe, pour qu'un shell ne puisse pas modifier le dossier en même temps.
const MARKER_MAX_AGE_MS = 10 * 60 * 1000

export async function withExclusiveWorkspace<T>(projectId: string, work: () => Promise<T>): Promise<T> {
  const marker = join(workspacesRoot(), `${projectId}.sync-lock`)
  const existing = await stat(marker).catch(() => null)
  if (existing && Date.now() - existing.mtimeMs < MARKER_MAX_AGE_MS) {
    throw createError({ statusCode: 409, statusMessage: 'The workspace is being synchronised. Try again in a moment.' })
  }
  await writeFile(marker, String(process.pid))
  try {
    // Le marqueur est posé avant cette vérification, le serveur de shell pose son verrou avant la sienne : l'un des deux voit l'autre
    if (await workspaceInUse(projectId)) {
      throw createError({ statusCode: 409, statusMessage: 'Close the shell before changing the workspace.' })
    }
    return await work()
  } finally {
    await rm(marker, { force: true })
  }
}

// Supprime le dossier de travail d'un projet et ses fichiers de suivi (le dossier personnel du compte reste)
export async function removeWorkspace(projectId: string): Promise<void> {
  await rm(workspaceDir(projectId), { recursive: true, force: true }).catch(() => {})
  for (const suffix of ['.sync.json', '.sync-lock', '.session']) {
    await rm(join(workspacesRoot(), `${projectId}${suffix}`), { force: true }).catch(() => {})
  }
}
