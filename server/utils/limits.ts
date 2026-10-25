import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

interface Limits {
  /** Espace total par compte (sources uploadées + sites publiés), en octets */
  storageQuotaBytes: number
  /** Builds exécutés en même temps sur le serveur */
  maxConcurrentBuilds: number
  /** Builds en même temps pour un même compte */
  maxBuildsPerUser: number
  /** Web services par compte (partagent le quota de stockage avec les sites) */
  maxWebServicesPerUser: number
  /** Projets de type shell (un dossier de travail permanent chacun) par compte */
  maxShellProjectsPerUser: number
  /** Buckets (stockage de fichiers) par compte ; leur contenu compte dans le quota de stockage */
  maxBucketsPerUser: number
  /** Taille maximale d'un fichier d'un bucket, en octets */
  maxBucketFileBytes: number
  /** Fichiers par bucket */
  maxBucketFiles: number
  /** Ressources de chaque web service (conteneur) */
  webServiceMemory: string
  webServiceCpus: string
}

// config/limits.json : lu par l'application et par le worker, source unique
export const limits = JSON.parse(readFileSync(resolve(process.cwd(), 'config/limits.json'), 'utf8')) as Limits
