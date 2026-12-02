import type { IconName } from '../constants/icons'

export type ProjectKind = 'none' | 'react' | 'bolt'
export type ProjectStatus = 'live' | 'building' | 'attention' | 'suspended'

export interface ProjectStats {
  deployments: number
  visits: string
  requests: string
  errors: string
}

export interface Project {
  id: string
  /** Droits du compte connecté : propriétaire, ou membre de l'équipe (developer : déploie ; viewer : lecture seule) */
  role: 'owner' | 'developer' | 'viewer'
  name: string
  url: string
  description: string
  kind: ProjectKind
  status: ProjectStatus
  /** Motif de la suspension par l'administration (vide si le projet n'est pas suspendu) */
  suspendedReason: string
  /** Capture d'écran du site publié (vide si aucune) */
  thumbnailUrl: string | null
  /** Site statique, web service (processus sur un port) ou shell (dossier de travail avec terminal, sans déploiement) */
  type: 'website' | 'webservice' | 'shell' | 'bucket'
  /** Origine du code : dépôt Git ou fichiers déposés */
  source: 'git' | 'upload'
  /** Branche du dernier déploiement (vide pour un upload) */
  branch: string
  /** Date ISO, utilisée pour le tri */
  updatedAt: string
  /** Libellé affiché, ex. « 2h ago » */
  updatedLabel: string
  stats: ProjectStats
  /** Octets stockés et nombre de fichiers (buckets) */
  sizeBytes: number
  fileCount: number
  sparkline: number[]
}

export interface UsageItem {
  label: string
  value: string
  /** Part du quota utilisé ; null si l'élément n'a pas de limite (la barre n'est pas affichée) */
  percent: number | null
  icon: IconName
}

export interface WorkspaceUsage {
  usedPercent: number
  period: string
  items: UsageItem[]
}

export interface ProjectsResponse {
  projects: Project[]
  usage: WorkspaceUsage
}
