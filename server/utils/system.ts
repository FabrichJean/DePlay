import { execFile } from 'node:child_process'
import { stat } from 'node:fs/promises'
import os from 'node:os'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)

export interface DiskInfo {
  path: string
  mount: string
  totalBytes: number
  usedBytes: number
  freeBytes: number
  percent: number
}

// Espace disque du volume qui porte ce dossier (df -Pk)
export async function diskOf(path: string): Promise<DiskInfo | null> {
  try {
    const { stdout } = await exec('df', ['-Pk', path], { timeout: 5000 })
    const line = stdout.trim().split('\n').pop()?.trim().split(/\s+/)
    if (!line || line.length < 6) return null
    const total = Number(line[1]) * 1024
    const used = Number(line[2]) * 1024
    return { path, mount: line[5], totalBytes: total, usedBytes: used, freeBytes: Number(line[3]) * 1024, percent: total ? Math.round((used / total) * 1000) / 10 : 0 }
  } catch {
    return null
  }
}

// Taille d'un dossier (du -sk), gardée une minute : les dossiers de stockage sont gros
const sizeCache = new Map<string, { at: number, bytes: number | null }>()

export async function folderBytes(path: string, maxAgeMs = 60_000): Promise<number | null> {
  const hit = sizeCache.get(path)
  if (hit && Date.now() - hit.at < maxAgeMs) return hit.bytes
  let bytes: number | null = null
  try {
    const { stdout } = await exec('du', ['-sk', path], { timeout: 30_000 })
    bytes = Number.parseInt(stdout, 10) * 1024
  } catch (error) {
    // du renvoie 1 quand il ne peut pas lire un sous-dossier mais donne quand même un total
    const out = (error as { stdout?: string }).stdout
    bytes = out ? Number.parseInt(out, 10) * 1024 : null
  }
  sizeCache.set(path, { at: Date.now(), bytes: Number.isFinite(bytes) ? bytes : null })
  return Number.isFinite(bytes) ? bytes : null
}

export type UnitState = 'active' | 'inactive' | 'failed' | 'activating' | 'unknown'

// État des services systemd (lecture seule, sans droits particuliers). « unknown » quand systemd est absent (poste de développement).
export async function unitStates(units: string[]): Promise<Record<string, UnitState>> {
  const states: Record<string, UnitState> = {}
  await Promise.all(units.map(async (unit) => {
    try {
      const { stdout } = await exec('systemctl', ['is-active', unit], { timeout: 5000 })
      states[unit] = (stdout.trim() as UnitState) || 'unknown'
    } catch (error) {
      const out = (error as { stdout?: string }).stdout?.trim()
      states[unit] = out === 'inactive' || out === 'failed' || out === 'activating' ? out : 'unknown'
    }
  }))
  return states
}

export interface HostStats {
  hostname: string
  platform: string
  uptimeSeconds: number
  load: number[]
  cpus: number
  memoryTotal: number
  memoryFree: number
  node: string
  appUptimeSeconds: number
  appMemory: number
}

export function hostStats(): HostStats {
  const memory = process.memoryUsage()
  return {
    hostname: os.hostname(),
    platform: `${os.type()} ${os.release()}`,
    uptimeSeconds: Math.round(os.uptime()),
    load: os.loadavg().map((value) => Math.round(value * 100) / 100),
    cpus: os.cpus().length,
    memoryTotal: os.totalmem(),
    memoryFree: os.freemem(),
    node: process.version,
    appUptimeSeconds: Math.round(process.uptime()),
    appMemory: memory.rss,
  }
}

// Fichier de la base SQLite d'après DATABASE_URL (« file:/chemin/dev.db »)
export function databasePath(): string | null {
  const url = process.env.DATABASE_URL ?? ''
  if (!url.startsWith('file:')) return null
  const path = url.slice(5).split('?')[0]
  return path.startsWith('/') ? path : resolve(process.cwd(), 'prisma', path)
}

export async function fileInfo(path: string | null): Promise<{ bytes: number, mode: string } | null> {
  if (!path) return null
  const info = await stat(path).catch(() => null)
  return info ? { bytes: info.size, mode: (info.mode & 0o777).toString(8).padStart(3, '0') } : null
}
