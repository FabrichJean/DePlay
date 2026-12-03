import { readFile } from 'node:fs/promises'
import { hostname } from 'node:os'
import { join, resolve } from 'node:path'
import { notify, notifyPlatform, processQueue, pruneNotifications } from '../../worker/notify.mjs'
import { siteDomain } from '../../utils/platform-urls.mjs'

// Surveillance en continu, lancée par server/plugins/background.ts :
//  • sites et services en ligne : une requête par minute sur leur adresse publique, disponibilité par heure, notification d'une panne ;
//  • plateforme : worker, serveur de shell, disque, sauvegarde — alerte à l'administrateur (DEPLAY_ALERT_EMAIL / DEPLAY_ALERT_WEBHOOK) ;
//  • envoi de la file de notifications.
const HOUR_MS = 60 * 60_000
const DOWN_AFTER = 3
const SITE_DOMAIN = siteDomain()

const minutes = (ms: number) => Math.max(1, Math.round(ms / 60_000))
function lengthOf(ms: number): string {
  const total = minutes(ms)
  if (total < 60) return `${total} min`
  const hours = Math.floor(total / 60)
  return `${hours} h ${total % 60 ? `${total % 60} min` : ''}`.trim()
}

// ───────────── sites et services ─────────────

interface CheckResult { ok: boolean, status: number | null, ms: number, error: string }

async function checkSite(url: string): Promise<CheckResult> {
  const started = Date.now()
  try {
    const response = await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(10_000), headers: { 'user-agent': 'Deplay-Uptime/1' } })
    await response.body?.cancel().catch(() => {})
    const ms = Date.now() - started
    return response.status >= 500 ? { ok: false, status: response.status, ms, error: `HTTP ${response.status}` } : { ok: true, status: response.status, ms, error: '' }
  } catch (error) {
    const reason = (error as { cause?: { code?: string } }).cause?.code || (error as Error).name || 'error'
    return { ok: false, status: null, ms: Date.now() - started, error: reason === 'TimeoutError' ? 'no answer in 10 s' : String(reason).slice(0, 80) }
  }
}

export async function runUptimeChecks(): Promise<void> {
  const projects = await prisma.project.findMany({
    where: { status: 'live', type: { in: ['website', 'webservice'] }, url: { not: '' } },
    select: { id: true, name: true, url: true, ownerId: true, updatedAt: true },
  })
  const targets = projects.filter((project) => {
    // Seules les adresses https du domaine des sites sont vérifiées (DEPLAY_UPTIME_ALLOW_HTTP=1 : http aussi, pour les essais en local)
    try {
      const url = new URL(project.url)
      return url.hostname.toLowerCase().endsWith(`.${SITE_DOMAIN}`) && (url.protocol === 'https:' || process.env.DEPLAY_UPTIME_ALLOW_HTTP === '1')
    } catch { return false }
  })
  const healthRows = await prisma.projectHealth.findMany({ where: { projectId: { in: targets.map((project) => project.id) } } })
  const healthOf = new Map(healthRows.map((row) => [row.projectId, row]))
  const hour = BigInt(Math.floor(Date.now() / HOUR_MS) * HOUR_MS)

  const queue = [...targets]
  const worker = async () => {
    for (let project = queue.shift(); project; project = queue.shift()) {
      // Un projet qui vient de changer (déploiement, redémarrage) a besoin d'un instant
      if (Date.now() - project.updatedAt.getTime() < 45_000) continue
      const result = await checkSite(project.url)
      const before = healthOf.get(project.id)
      const failures = result.ok ? 0 : (before?.failures ?? 0) + 1
      const wasDown = before?.state === 'down'
      const state = result.ok ? 'up' : failures >= DOWN_AFTER ? 'down' : (before?.state === 'up' ? 'up' : before?.state ?? 'unknown')
      const now = new Date()
      await prisma.projectHealth.upsert({
        where: { projectId: project.id },
        create: { projectId: project.id, state, failures, lastCheckAt: now, lastStatus: result.status, lastLatencyMs: result.ms, lastError: result.error, downSince: state === 'down' ? now : null, changedAt: now },
        update: {
          state, failures, lastCheckAt: now, lastStatus: result.status, lastLatencyMs: result.ms, lastError: result.error,
          ...(state === 'down' && !wasDown ? { downSince: now, changedAt: now } : {}),
          ...(state !== 'down' && wasDown ? { downSince: null, changedAt: now } : {}),
        },
      })
      await prisma.healthHour.upsert({
        where: { projectId_hour: { projectId: project.id, hour } },
        create: { projectId: project.id, hour, checks: 1, failures: result.ok ? 0 : 1, totalMs: result.ms },
        update: { checks: { increment: 1 }, failures: { increment: result.ok ? 0 : 1 }, totalMs: { increment: result.ms } },
      })

      if (state === 'down' && !wasDown) {
        await notify(prisma, project.ownerId, 'site.down', { project: project.name, projectId: project.id, url: project.url, minutes: DOWN_AFTER, reason: result.error })
      } else if (result.ok && wasDown) {
        const since = before?.downSince?.getTime()
        await notify(prisma, project.ownerId, 'site.recovered', { project: project.name, projectId: project.id, url: project.url, downtime: since ? lengthOf(Date.now() - since) : '' })
      }
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker))
}

// Données de surveillance qui ne servent plus : projets supprimés, heures de plus de 8 jours
export async function pruneMonitoring(): Promise<void> {
  const ids = (await prisma.project.findMany({ select: { id: true } })).map((row) => row.id)
  await prisma.projectHealth.deleteMany({ where: { projectId: { notIn: ids } } })
  await prisma.healthHour.deleteMany({ where: { OR: [{ projectId: { notIn: ids } }, { hour: { lt: BigInt(Date.now() - 8 * 24 * HOUR_MS) } }] } })
  await prisma.webhookDelivery.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 30 * 24 * HOUR_MS) } } })
  await pruneNotifications(prisma)
}

// ───────────── plateforme ─────────────

interface ActiveAlert { since: number, notifiedAt: number, strikes: number }
const alerts = new Map<string, ActiveAlert>()
const bootedAt = Date.now()
const REMIND_MS = 12 * HOUR_MS

async function conditions(): Promise<Record<string, string>> {
  const found: Record<string, string> = {}
  // Au démarrage de l'application, le worker n'a pas encore eu le temps de se manifester
  if (Date.now() - bootedAt > 90_000) {
    const worker = await readSnapshot('worker')
    if (!worker.updatedAt || Date.now() - worker.updatedAt.getTime() > 60_000) found['worker'] = 'The build worker is not reporting: builds, scheduled tasks and publishing are stopped.'
    const shell = await readSnapshot('shell')
    if (!shell.updatedAt || Date.now() - shell.updatedAt.getTime() > 60_000) found['shell'] = 'The shell server is not reporting: shells and public preview links are down.'
  }
  const disk = await diskOf(storageRoots().projects)
  if (disk && disk.percent >= 90) found['disk'] = `The disk holding the storage is ${disk.percent}% full (${Math.round(disk.freeBytes / 1_048_576)} MB free).`
  try {
    const status = JSON.parse(await readFile(join(resolve(projectStorageRoot(), '..'), 'backup-status.json'), 'utf8')) as { at?: string }
    const age = status.at ? Date.now() - new Date(status.at).getTime() : Infinity
    if (age > 36 * HOUR_MS) found['backup'] = `The last backup is ${Number.isFinite(age) ? `${Math.round(age / HOUR_MS)} hours old` : 'unknown'}: the nightly backup is not running.`
  } catch { /* pas de sauvegarde configurée (poste de développement) */ }
  const expiring = await prisma.customDomain.count({ where: { status: 'active', certExpiresAt: { lt: new Date(Date.now() + 10 * 24 * HOUR_MS) } } })
  if (expiring) found['certs'] = `${expiring} custom domain certificate${expiring > 1 ? 's expire' : ' expires'} in less than 10 days: automatic renewal is not working (check certbot.timer).`
  return found
}

export async function runPlatformAlerts(): Promise<void> {
  const found = await conditions()
  const host = hostname()
  for (const [key, text] of Object.entries(found)) {
    const known = alerts.get(key)
    if (!known) {
      // Deux constats de suite avant d'alerter : un à-coup ne déclenche rien
      alerts.set(key, { since: Date.now(), notifiedAt: 0, strikes: 1 })
      continue
    }
    known.strikes++
    if (known.strikes >= 2 && (!known.notifiedAt || Date.now() - known.notifiedAt > REMIND_MS)) {
      if (await notifyPlatform(prisma, `platform.${key}`, { level: 'danger', title: `Deplay alert (${host}): ${key}`, body: text, link: '/admin' })) known.notifiedAt = Date.now()
    }
  }
  for (const [key, known] of [...alerts.entries()]) {
    if (found[key]) continue
    alerts.delete(key)
    if (known.notifiedAt) await notifyPlatform(prisma, `platform.${key}.resolved`, { level: 'success', title: `Deplay recovered (${host}): ${key}`, body: `The problem lasted about ${lengthOf(Date.now() - known.since)}.`, link: '/admin' })
  }
}

export { processQueue }
