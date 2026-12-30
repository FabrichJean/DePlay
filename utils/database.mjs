// Bases MySQL des web services : règles communes à l'application, à l'interface et au worker (aucune dépendance).

/** Nom de la base, du compte et de l'hôte vus par le service. Fixes : chaque service a sa propre instance, sur son propre réseau. */
export const DB_NAME = 'app'
export const DB_USER = 'app'
export const DB_HOST = 'db'
export const DB_PORT = 3306

/** Variables données au service au démarrage. Elles remplacent celles du même nom définies dans le projet. */
export const DB_ENV_NAMES = ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_DATABASE', 'DB_USER', 'DB_USERNAME', 'DB_PASSWORD', 'DB_SSL', 'DATABASE_URL']

/** @param {string} password */
export function databaseEnv(password) {
  return {
    DB_HOST,
    DB_PORT: String(DB_PORT),
    DB_NAME,
    DB_DATABASE: DB_NAME,
    DB_USER,
    DB_USERNAME: DB_USER,
    DB_PASSWORD: password,
    // Le trafic ne quitte pas le réseau privé entre les deux conteneurs ; le certificat auto-signé de MySQL serait refusé par la plupart des clients
    DB_SSL: 'false',
    DATABASE_URL: `mysql://${DB_USER}:${encodeURIComponent(password)}@${DB_HOST}:${DB_PORT}/${DB_NAME}`,
  }
}

// Sauvegardes : <AAAAMMJJ>-<HHMMSS>-<type>.sql.gz (UTC). Le motif strict sert aussi de protection contre les chemins « ../ ».
const BACKUP_NAME = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(daily|manual|prerestore|final)\.sql\.gz$/
/** Nombre de sauvegardes gardées par type */
export const BACKUPS_KEPT = { daily: 7, manual: 3, prerestore: 2, final: 1 }
/** Jours pendant lesquels les sauvegardes d'une base supprimée restent sur le serveur */
export const DELETED_BACKUP_DAYS = 7

/** @param {string} kind @param {Date} [date] */
export function backupName(kind, date = new Date()) {
  return `${date.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}-${kind}.sql.gz`
}

/** @param {unknown} name */
export function parseBackupName(name) {
  const match = typeof name === 'string' ? BACKUP_NAME.exec(name) : null
  if (!match) return null
  const [, y, mo, d, h, mi, s, kind] = match
  return { name: match[0], kind, createdAt: `${y}-${mo}-${d}T${h}:${mi}:${s}Z` }
}

/** Sauvegardes à supprimer : au-delà du nombre gardé pour leur type, les plus anciennes d'abord. @param {string[]} names */
export function backupsToPrune(names) {
  const seen = {}
  return names
    .filter((name) => parseBackupName(name))
    .sort()
    .reverse()
    .filter((name) => {
      const { kind } = parseBackupName(name)
      seen[kind] = (seen[kind] ?? 0) + 1
      return seen[kind] > BACKUPS_KEPT[kind]
    })
}
