import type { H3Event } from 'h3'
import type { CronJob } from '@prisma/client'
import { describeCron, minGapMinutes, nextRun, nextRuns, parseCron } from '../../worker/cron.mjs'

// Tâches planifiées d'un web service : chaque tâche appelle un chemin du service (sur 127.0.0.1) à l'heure du cron, en UTC.
const PATH_PATTERN = /^\/[A-Za-z0-9\-._~!$&'()*+,;=:@%/]*(\?[A-Za-z0-9\-._~!$&'()*+,;=:@%/?]*)?$/

export interface CronInput {
  name?: string
  schedule?: string
  method?: 'GET' | 'POST'
  path?: string
  timeoutSec?: number
  enabled?: boolean
}

function fail(message: string, field: string): never {
  throw createError({ statusCode: 400, statusMessage: message, data: { errors: { [field]: message } } })
}

// Valide ce que l'utilisateur envoie ; `partial` : une modification ne contient que les champs changés
export function parseCronInput(body: Record<string, unknown> | null | undefined, partial: boolean): CronInput {
  const data: CronInput = {}
  const input = body ?? {}

  if (!partial || input.name !== undefined) {
    const name = typeof input.name === 'string' ? input.name.trim() : ''
    if (!name || name.length > 60 || /[\u0000-\u001f\u007f]/.test(name)) fail('Give the task a name of 1 to 60 characters.', 'name')
    data.name = name
  }
  if (!partial || input.schedule !== undefined) {
    const schedule = typeof input.schedule === 'string' ? input.schedule.trim().replace(/\s+/g, ' ') : ''
    try { parseCron(schedule) } catch (error) { fail(`Invalid schedule: ${(error as Error).message}.`, 'schedule') }
    if (!nextRun(schedule)) fail('This schedule never runs.', 'schedule')
    const gap = minGapMinutes(schedule)
    if (gap < limits.cronMinIntervalMinutes) fail(`A task cannot run more often than every ${limits.cronMinIntervalMinutes} minute${limits.cronMinIntervalMinutes > 1 ? 's' : ''}.`, 'schedule')
    data.schedule = schedule
  }
  if (!partial || input.method !== undefined) {
    const method = typeof input.method === 'string' ? input.method.toUpperCase() : 'POST'
    if (method !== 'GET' && method !== 'POST') fail('The method must be GET or POST.', 'method')
    data.method = method
  }
  if (!partial || input.path !== undefined) {
    const path = typeof input.path === 'string' ? input.path.trim() : ''
    if (!path || path.length > 200 || path.startsWith('//') || !PATH_PATTERN.test(path)) fail('The path must start with / (for example /api/cleanup) and use URL characters only.', 'path')
    data.path = path
  }
  if (!partial || input.timeoutSec !== undefined) {
    const timeout = input.timeoutSec === undefined ? 30 : Number(input.timeoutSec)
    if (!Number.isInteger(timeout) || timeout < 1 || timeout > 300) fail('The timeout must be between 1 and 300 seconds.', 'timeoutSec')
    data.timeoutSec = timeout
  }
  if (input.enabled !== undefined) {
    if (typeof input.enabled !== 'boolean') fail('enabled must be true or false.', 'enabled')
    data.enabled = input.enabled
  }
  return data
}

// Projet de la requête : de l'utilisateur, web service, non suspendu
export async function loadCronProject(event: H3Event, { write }: { write: boolean }) {
  const userId = currentUserId(event)
  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  await assertAccess(project, userId, write ? 'developer' : 'viewer')
  if (project.type !== 'webservice') throw createError({ statusCode: 400, statusMessage: 'Scheduled tasks are only available for web services.' })
  if (write) assertActive(project)
  return project
}

export async function loadCronJob(event: H3Event, projectId: string): Promise<CronJob> {
  const jobId = getRouterParam(event, 'jobId')
  const job = jobId ? await prisma.cronJob.findUnique({ where: { id: jobId } }) : null
  if (!job || job.projectId !== projectId) throw createError({ statusCode: 404, statusMessage: 'Task not found' })
  return job
}

export function cronJobView(row: CronJob) {
  return {
    id: row.id,
    name: row.name,
    schedule: row.schedule,
    description: describeCron(row.schedule),
    method: row.method,
    path: row.path,
    timeoutSec: row.timeoutSec,
    enabled: row.enabled,
    nextRunAt: row.enabled && row.nextRunAt ? row.nextRunAt.toISOString() : null,
    upcoming: row.enabled ? nextRuns(row.schedule, 3).map((date) => date.toISOString()) : [],
    runRequested: row.runRequested,
    lastRunAt: row.lastRunAt?.toISOString() ?? null,
    lastStatus: row.lastStatus,
    lastCode: row.lastCode,
    failures: row.failures,
  }
}

export { nextRun }
