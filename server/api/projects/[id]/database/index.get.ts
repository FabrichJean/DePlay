import { DB_ENV_NAMES } from '../../../../../utils/database.mjs'

// Base MySQL du service : état, taille et sauvegardes (sans aucun mot de passe)
export default defineEventHandler(async (event) => {
  const project = await loadDatabaseProject(event, { write: false })
  const row = await prisma.database.findUnique({ where: { projectId: project.id } })
  // Variables du projet que la base remplace (noms seulement)
  const overridden = readProjectEnv(project.envVars).map((variable) => variable.key).filter((key) => DB_ENV_NAMES.includes(key))
  return {
    database: row ? databaseView(row) : null,
    backups: row ? await listBackups(row.id) : [],
    maxBytes: limits.maxDatabaseBytes,
    envNames: DB_ENV_NAMES,
    overridden,
  }
})
