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

export async function getClerkCount(event: H3Event): Promise<number | null> {
  try { return await clerkClient(event).users.getCount() } catch { return null }
}

export async function getRecentSignups(event: H3Event, limit: number) {
  try {
    const { users } = await listUsers(event, { limit, offset: 0, orderBy: '-created_at' })
    return users
  } catch {
    return []
  }
}
