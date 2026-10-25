import { dirname, join, resolve } from 'node:path'
import { stat } from 'node:fs/promises'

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
