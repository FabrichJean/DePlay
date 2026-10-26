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

export const DEFAULT_ANNOUNCEMENT: Announcement = { enabled: false, level: 'info', text: '' }
export const DEFAULT_CONTROLS: Controls = { buildsPaused: false, shellsPaused: false, uploadsPaused: false, message: '' }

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
