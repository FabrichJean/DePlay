// Réglages globaux de la plateforme (table PlatformSetting) : annonce affichée à tous, pauses (builds, shells, envois).
// Lus souvent (chaque création de déploiement, chaque page) : gardés quelques secondes en mémoire.
export interface Announcement {
  enabled: boolean
  level: 'info' | 'warning' | 'danger'
  text: string
}

export interface Controls {
  buildsPaused: boolean
  shellsPaused: boolean
  uploadsPaused: boolean
  /** Message montré aux utilisateurs quand une action est refusée à cause d'une pause */
  message: string
}

export interface AndroidBuildStatus {
  status: 'idle' | 'running' | 'success' | 'failed'
  phase: 'idle' | 'checking' | 'building' | 'publishing' | 'ready'
  progress: number
  message: string
  versionName: string
  versionCode: number
  startedAt: string | null
  updatedAt: string | null
  releaseId: string | null
  sha256: string | null
  pid: number | null
  logs: string[]
}

export const DEFAULT_ANNOUNCEMENT: Announcement = { enabled: false, level: 'info', text: '' }
export const DEFAULT_CONTROLS: Controls = { buildsPaused: false, shellsPaused: false, uploadsPaused: false, message: '' }
export const DEFAULT_ANDROID_BUILD_STATUS: AndroidBuildStatus = {
  status: 'idle',
  phase: 'idle',
  progress: 0,
  message: 'No Android release build is running.',
  versionName: '',
  versionCode: 0,
  startedAt: null,
  updatedAt: null,
  releaseId: null,
  sha256: null,
  pid: null,
  logs: [],
}

export function normalizeAndroidBuildStatus(status: AndroidBuildStatus): AndroidBuildStatus {
  if (status.status !== 'running' || !status.updatedAt) return status

  const updatedAtMs = Date.parse(status.updatedAt)
  if (Number.isNaN(updatedAtMs)) return status

  const staleMs = 120_000
  if ((Date.now() - updatedAtMs) > staleMs) {
    return {
      ...status,
      status: 'failed',
      phase: 'idle',
      progress: 100,
      message: 'Android build is no longer active. The previous log output is shown for reference.',
      updatedAt: new Date().toISOString(),
    }
  }

  return status
}

const TTL_MS = 3000
const cache = new Map<string, { at: number, value: unknown }>()

export async function getSetting<T extends object>(key: string, fallback: T): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T
  const row = await prisma.platformSetting.findUnique({ where: { key } })
  let value = fallback
  if (row) {
    try { value = { ...fallback, ...JSON.parse(row.value) } } catch { value = fallback }
  }
  cache.set(key, { at: Date.now(), value })
  return value
}

export async function setSetting(key: string, value: object, by: string): Promise<void> {
  const json = JSON.stringify(value)
  await prisma.platformSetting.upsert({
    where: { key },
    create: { key, value: json, updatedBy: by },
    update: { value: json, updatedBy: by },
  })
  cache.delete(key)
}

export const getAnnouncement = () => getSetting<Announcement>('announcement', DEFAULT_ANNOUNCEMENT)
export const getControls = () => getSetting<Controls>('controls', DEFAULT_CONTROLS)

type Pause = 'builds' | 'shells' | 'uploads'

// Refuse l'action (503) quand l'administration a mis cette fonction en pause
export async function assertNotPaused(pause: Pause): Promise<void> {
  const controls = await getControls()
  const paused = pause === 'builds' ? controls.buildsPaused : pause === 'shells' ? controls.shellsPaused : controls.uploadsPaused
  if (!paused) return
  const what = pause === 'builds' ? 'Deployments are' : pause === 'shells' ? 'Shells are' : 'Uploads are'
  throw createError({
    statusCode: 503,
    statusMessage: controls.message || `${what} paused for maintenance. Try again later.`,
    data: { code: 'paused', pause },
  })
}
