export const DB_NAME: string
export const DB_USER: string
export const DB_HOST: string
export const DB_PORT: number
export const DB_ENV_NAMES: string[]
export const BACKUPS_KEPT: Record<BackupKind, number>
export const DELETED_BACKUP_DAYS: number
export type BackupKind = 'daily' | 'manual' | 'prerestore' | 'final'
export interface BackupInfo { name: string, kind: BackupKind, createdAt: string }
export function databaseEnv(password: string): Record<string, string>
export function backupName(kind: BackupKind, date?: Date): string
export function parseBackupName(name: unknown): BackupInfo | null
export function backupsToPrune(names: string[]): string[]
