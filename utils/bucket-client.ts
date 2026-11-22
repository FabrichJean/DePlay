import { isUnlimited } from './limits-format.mjs'

// Aides de l'explorateur de fichiers des buckets (navigateur)
export interface BucketEntry {
  name: string
  type: 'file' | 'folder'
  size: number
  mtime: number
  mime: string | null
  preview: 'image' | 'pdf' | 'audio' | 'video' | 'text' | null
  /** Chemin complet : renseigné par la recherche */
  path?: string
}

export interface BucketInfo {
  id: string
  name: string
  bytes: number
  files: number
  accountUsedBytes: number
  quotaBytes: number
  maxFileBytes: number
  maxFiles: number
}

export const joinBucketPath = (folder: string, name: string): string => (folder ? `${folder}/${name}` : name)

export const parentBucketPath = (path: string): string => path.split('/').slice(0, -1).join('/')

export const baseName = (path: string): string => path.split('/').pop() ?? path

export function formatSize(bytes: number): string {
  if (isUnlimited(bytes)) return 'Unlimited'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

export function formatModified(mtime: number): string {
  const date = new Date(mtime)
  const elapsed = Date.now() - mtime
  if (elapsed < 60_000) return 'just now'
  if (elapsed < 3_600_000) return `${Math.floor(elapsed / 60_000)} min ago`
  if (elapsed < 86_400_000) return `${Math.floor(elapsed / 3_600_000)} h ago`
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

export function iconFor(entry: Pick<BucketEntry, 'type' | 'preview' | 'name'>): 'folder' | 'image' | 'film' | 'music' | 'fileText' | 'archive' | 'file' {
  if (entry.type === 'folder') return 'folder'
  if (entry.preview === 'image') return 'image'
  if (entry.preview === 'video') return 'film'
  if (entry.preview === 'audio') return 'music'
  if (entry.preview === 'text') return 'fileText'
  if (/\.(zip|gz|tar|7z|rar)$/i.test(entry.name)) return 'archive'
  return 'file'
}

// URL d'un fichier du bucket (téléchargement ou affichage), authentifiée par la session
export const bucketFileUrl = (bucketId: string, path: string, download = false): string =>
  `/api/buckets/${bucketId}/file?path=${encodeURIComponent(`/${path}`)}${download ? '&download=1' : ''}`

export const bucketZipUrl = (bucketId: string, paths: string[]): string =>
  `/api/buckets/${bucketId}/zip?${paths.map((path) => `path=${encodeURIComponent(`/${path}`)}`).join('&')}`

export function apiErrorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  const known = error as { data?: { statusMessage?: string }, statusMessage?: string }
  return known.data?.statusMessage ?? known.statusMessage ?? fallback
}
