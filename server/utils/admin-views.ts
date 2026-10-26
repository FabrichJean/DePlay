import type { AuditLog } from '@prisma/client'
import { clerkClient } from '@clerk/nuxt/server'
import type { H3Event } from 'h3'

// Formes partagées entre les routes d'administration

export interface WorkerSnapshot {
  startedAt: string
  maxBuilds: number
  maxBuildsPerUser: number
  activeBuilds: { deploymentId: string, name: string, ownerId: string | null, startedAt: string }[]
  paused: boolean
}

export interface ShellSnapshot {
  startedAt: string
  maxSessions: number
  sessions: {
    projectId: string
    projectName: string
    ownerId: string
    container: string
    startedAt: string
    lastInputAt: string
    tabs: number
    links: { slug: string, port: number, url: string, expiresAt: string | null, warning: boolean, requests: number }[]
  }[]
  starting: number
  bannedIps: { ip: string, until: string, manual: boolean }[]
  openByIp: { ip: string, open: number }[]
}

export function auditView(row: AuditLog) {
  let details: unknown = {}
  try { details = JSON.parse(row.details) } catch { details = {} }
  return {
    id: row.id,
    at: row.createdAt.toISOString(),
    actorId: row.actorId,
    actor: row.actorName,
    action: row.action,
    targetType: row.targetType,
    targetId: row.targetId,
    target: row.targetName,
    details,
    ip: row.ip,
  }
}

// Chiffres Clerk gardés 30 secondes : la vue d'ensemble se relit toutes les 15 s, Clerk n'a pas besoin d'être interrogé à chaque fois
let countCache: { at: number, value: number | null } | null = null
let signupsCache: { at: number, value: Awaited<ReturnType<typeof listUsers>>['users'] } | null = null
const MEMO_MS = 30_000

export async function getClerkCount(event: H3Event): Promise<number | null> {
  if (countCache && Date.now() - countCache.at < MEMO_MS) return countCache.value
  let value: number | null = null
  try { value = await clerkClient(event).users.getCount() } catch { value = countCache?.value ?? null }
  countCache = { at: Date.now(), value }
  return value
}

export async function getRecentSignups(event: H3Event, limit: number) {
  if (signupsCache && Date.now() - signupsCache.at < MEMO_MS) return signupsCache.value
  let users: Awaited<ReturnType<typeof listUsers>>['users'] = []
  try {
    users = (await listUsers(event, { limit, offset: 0, orderBy: '-created_at' })).users
  } catch {
    users = signupsCache?.value ?? []
  }
  signupsCache = { at: Date.now(), value: users }
  return users
}
