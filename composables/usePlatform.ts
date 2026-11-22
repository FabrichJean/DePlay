import type { PublicNews } from '~/types/news'

export interface PlatformState {
  announcement: { level: 'info' | 'warning' | 'danger', text: string } | null
  paused: { builds: boolean, shells: boolean, uploads: boolean, message: string }
  suspended: { reason: string } | null
  admin: boolean
  news: PublicNews[]
  limits: { storageQuotaBytes: number, maxWebServices: number, maxShellProjects: number, maxBuckets: number, maxBuilds: number, webServiceMemory: string, webServiceCpus: string }
}

// Annonce de l'administration, pauses, suspension du compte et limites du compte. Partagé par toute l'interface (clé « platform »).
export function usePlatform() {
  return useFetch<PlatformState>('/api/platform', { key: 'platform', server: false, lazy: true })
}
