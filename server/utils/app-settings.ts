// Règles du téléchargement de l'application mobile (réglées dans Administration → Android)
export interface AppDownloadSettings {
  /** Le site public propose le téléchargement */
  enabled: boolean
  /** Il faut un compte Deplay connecté pour obtenir un lien */
  requireAccount: boolean
  /** Durée de vie d'un lien, en minutes */
  linkMinutes: number
  /** Nombre de téléchargements (complets ou non) qu'un lien autorise */
  maxDownloadsPerLink: number
  /** Liens émis par adresse IP et par heure */
  linksPerIpPerHour: number
}

export function getAppSettings(): Promise<AppDownloadSettings> {
  return getSetting<AppDownloadSettings>('appDownload', DEFAULT_APP_SETTINGS)
}

export const DEFAULT_APP_SETTINGS: AppDownloadSettings = { enabled: true, requireAccount: false, linkMinutes: 10, maxDownloadsPerLink: 3, linksPerIpPerHour: 20 }

