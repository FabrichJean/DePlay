import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)

async function backupStatus(): Promise<{ at: string, name: string, kilobytes: number, count: number } | null> {
  const file = join(resolve(projectStorageRoot(), '..'), 'backup-status.json')
  try { return JSON.parse(await readFile(file, 'utf8')) } catch { return null }
}

async function gitVersion(): Promise<string | null> {
  try {
    const { stdout } = await exec('git', ['rev-parse', '--short', 'HEAD'], { cwd: process.cwd(), timeout: 5000 })
    return stdout.trim()
  } catch { return null }
}

// L'application voit-elle nginx ? Une réponse HTTP, quelle qu'elle soit, prouve qu'il écoute
async function nginxUp(): Promise<boolean> {
  try {
    await fetch('http://127.0.0.1:80/', { method: 'HEAD', signal: AbortSignal.timeout(2500), redirect: 'manual' })
    return true
  } catch { return false }
}

// Machine, processus, services, base de données, sauvegardes
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const roots = storageRoots()
  const dbPath = databasePath()

  const [units, nginx, podmanInfo, worker, shell, backup, version, rootDisk, storageDisk, workspaceDisk, dbFile, counts] = await Promise.all([
    unitStates(['deplay-worker', 'deplay-shell', 'deplay-egress', 'deplay-backup.timer']),
    nginxUp(),
    podman(['version', '--format', '{{.Client.Version}}'], 8000),
    readSnapshot<WorkerSnapshot>('worker'),
    readSnapshot<ShellSnapshot>('shell'),
    backupStatus(),
    gitVersion(),
    diskOf('/'),
    diskOf(roots.projects),
    diskOf(roots.workspaces),
    fileInfo(dbPath),
    Promise.all([
      prisma.project.count(), prisma.deployment.count(), prisma.apiToken.count(), prisma.shellTicket.count(),
      prisma.bucketShare.count(), prisma.auditLog.count(), prisma.controlCommand.count(),
    ]),
  ])

  const seen = new Set<string>()
  const disks = [rootDisk, storageDisk, workspaceDisk].filter((disk): disk is DiskInfo => Boolean(disk)).filter((disk) => !seen.has(disk.mount) && seen.add(disk.mount))

  return {
    host: hostStats(),
    version,
    units,
    nginx,
    podman: { available: podmanInfo.code === 0, version: podmanInfo.code === 0 ? podmanInfo.stdout.trim() : null },
    worker: { alive: worker.alive, updatedAt: worker.updatedAt?.toISOString() ?? null, startedAt: worker.data?.startedAt ?? null, activeBuilds: worker.data?.activeBuilds.length ?? 0 },
    shell: { alive: shell.alive, updatedAt: shell.updatedAt?.toISOString() ?? null, startedAt: shell.data?.startedAt ?? null, sessions: shell.data?.sessions.length ?? 0 },
    disks,
    database: {
      path: dbPath ? basename(dbPath) : null,
      bytes: dbFile?.bytes ?? null,
      mode: dbFile?.mode ?? null,
      rows: { projects: counts[0], deployments: counts[1], tokens: counts[2], shellTickets: counts[3], shares: counts[4], audit: counts[5], commands: counts[6] },
    },
    backup,
  }
})
