// Réponse de /api/usage : consommation du compte, projet par projet

export interface UsageProject {
  id: string
  name: string
  type: 'website' | 'webservice' | 'shell' | 'bucket'
  /** Octets comptés dans le quota (sources + site publié, ou contenu d'un bucket) */
  storageBytes: number
  /** Trafic des 14 derniers jours (journal nginx du site) */
  visits: number
  requests: number
  errors: number
  bytes: number
  /** Déploiements créés sur les 14 derniers jours */
  deployments: number
  /** Visites par jour, du plus ancien au plus récent */
  daily: number[]
}

export interface UsageResponse {
  storage: {
    usedBytes: number
    quotaBytes: number
    percent: number
    /** Octets par type de projet */
    byType: { type: UsageProject['type'], bytes: number, count: number }[]
  }
  projects: UsageProject[]
}
