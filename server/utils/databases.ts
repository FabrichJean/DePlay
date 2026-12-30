import type { H3Event } from 'h3'
import type { Database } from '@prisma/client'
import { readdir, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseBackupName } from '../../utils/database.mjs'
import type { BackupInfo } from '../../utils/database.mjs'

// Base MySQL d'un web service. L'application enregistre les demandes ; le worker (worker/databases.mjs) les exécute.
// Réservé au propriétaire connecté dans le navigateur : ni l'équipe, ni un jeton CLI (une base contient les données des utilisateurs du service).
export async function loadDatabaseProject(event: H3Event, { write }: { write: boolean }) {
  const { userId } = requireSessionUser(event)
  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  assertOwner(project, userId as string)
  if (project.type !== 'webservice') throw createError({ statusCode: 400, statusMessage: 'Databases are only available for web services.' })
  if (write) assertActive(project)
  return project
}

export async function loadDatabase(projectId: string): Promise<Database> {
  const row = await prisma.database.findUnique({ where: { projectId } })
  if (!row) throw createError({ statusCode: 404, statusMessage: 'This service has no database.' })
  return row
}

const backupsDir = (id: string): string => join(resolve(process.env.DATABASE_BACKUPS_DIR ?? resolve(process.cwd(), 'storage/database-backups')), id)

export async function listBackups(databaseId: string): Promise<(BackupInfo & { bytes: number })[]> {
  const names = await readdir(backupsDir(databaseId)).catch(() => [] as string[])
  const found = await Promise.all(names.map(async (name) => {
    const info = parseBackupName(name)
    const file = info && await stat(join(backupsDir(databaseId), info.name)).catch(() => null)
    return info && file ? { ...info, bytes: file.size } : null
  }))
  return found.filter((item) => item !== null).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

// Le nom doit suivre le motif exact des sauvegardes : aucun chemin ne peut sortir du dossier de la base
export async function findBackup(databaseId: string, name: unknown): Promise<{ path: string, name: string, bytes: number }> {
  const backup = (await listBackups(databaseId)).find((item) => item.name === name)
  if (!backup) throw createError({ statusCode: 404, statusMessage: 'Backup not found' })
  return { path: join(backupsDir(databaseId), backup.name), name: backup.name, bytes: backup.bytes }
}

// Une seule demande à la fois, sur une base en marche. La condition est dans l'écriture : deux clics simultanés n'en laissent passer qu'une.
export async function requestDatabaseAction(row: Database, requested: string): Promise<void> {
  const { count } = await prisma.database.updateMany({ where: { id: row.id, status: 'running', requested: '' }, data: { requested, error: '' } })
  if (!count) throw createError({ statusCode: 409, statusMessage: 'The database is busy or not running. Try again in a moment.' })
}

// Jamais les mots de passe : le service les reçoit directement
export function databaseView(row: Database) {
  return {
    status: row.status,
    error: row.error,
    pending: row.requested.split(':')[0],
    sizeBytes: row.sizeBytes,
    overLimit: row.overLimit,
    ready: Boolean(row.initializedAt),
    lastBackupAt: row.lastBackupAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}
