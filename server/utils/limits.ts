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
  /** Versions précédentes d'un site gardées pour le retour arrière (copie du dossier publié) */
  releasesKept: number
  /** Versions précédentes d'un web service gardées pour le retour arrière (dossier de build complet, avec ses dépendances) */
  serviceReleasesKept: number
  /** Tâches planifiées par web service */
  maxCronJobsPerService: number
  /** Écart minimal entre deux exécutions d'une tâche, en minutes */
  cronMinIntervalMinutes: number
  /** Domaines personnalisés par projet et par compte */
  maxCustomDomainsPerProject: number
  maxCustomDomainsPerAccount: number
  /** Bases MySQL par compte, et sur tout le serveur (chacune réserve jusqu'à databaseMemory) */
  maxDatabasesPerUser: number
  maxDatabasesPlatform: number
  /** Taille d'une base ; au-delà elle passe en lecture et suppression seulement */
  maxDatabaseBytes: number
}

// config/limits.json : lu par l'application et par le worker, source unique
export const limits = JSON.parse(readFileSync(resolve(process.cwd(), 'config/limits.json'), 'utf8')) as Limits

// Grand nombre utilisé pour signifier « illimité » (compte administrateur) sans jamais écrire Infinity dans une
// réponse JSON (JSON.stringify(Infinity) devient null, ce qui casserait l'API). Même seuil côté affichage,
// voir utils/limits-format.ts.
export const UNLIMITED = Number.MAX_SAFE_INTEGER
