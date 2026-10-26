// Réponse de /api/overview : ce que la page d'accueil affiche en plus des projets, déploiements et services

export interface OverviewDay {
  /** Jour UTC, « 2026-10-26 » */
  day: string
  visits: number
  requests: number
  errors: number
  deployed: number
  failed: number
}

export interface OverviewHealthItem {
  projectId: string
  name: string
  type: 'website' | 'webservice'
  url: string
  /** « up », « down » ou « unknown » (pas encore vérifié) */
  state: 'up' | 'down' | 'unknown'
  downSince: string | null
  lastCheckAt: string | null
  lastLatencyMs: number | null
  lastError: string
  /** Disponibilité sur 24 h ; null tant qu'aucune vérification n'a eu lieu */
  uptimePercent: number | null
  avgLatencyMs: number | null
  /** 24 heures, la plus ancienne d'abord : part d'échecs de l'heure (0 à 1), null sans vérification */
  bars: (number | null)[]
}

export interface OverviewResponse {
  generatedAt: string
  /** 14 jours UTC, du plus ancien au plus récent */
  days: OverviewDay[]
  traffic: {
    visits: number
    requests: number
    errors: number
    bytes: number
    top: { id: string, name: string, visits: number, requests: number }[]
  }
  deployments: {
    deployed: number
    failed: number
    /** Part des builds terminés qui ont réussi, sur 14 jours ; null s'il n'y en a pas */
    successPercent: number | null
    /** Dernier déploiement de chaque projet qui en a un */
    latest: { id: string, projectId: string, status: string, createdAt: string }[]
  }
  health: {
    monitored: number
    up: number
    down: number
    unknown: number
    uptimePercent: number | null
    avgLatencyMs: number | null
    items: OverviewHealthItem[]
  }
  domains: {
    total: number
    active: number
    pending: number
    problems: { id: string, projectId: string, projectName: string, domain: string, status: string, detail: string }[]
    expiring: { id: string, projectId: string, projectName: string, domain: string, daysLeft: number }[]
  }
  cron: {
    jobs: number
    enabled: number
    failing: { id: string, projectId: string, projectName: string, name: string, failures: number, lastRunAt: string | null }[]
  }
  notifications: {
    /** Au moins un canal (e-mail ou webhook) activé avec au moins un événement */
    active: boolean
  }
  quotas: {
    webServices: { used: number, max: number }
    shells: { used: number, max: number }
    buckets: { used: number, max: number }
    domains: { used: number, max: number }
  }
}
