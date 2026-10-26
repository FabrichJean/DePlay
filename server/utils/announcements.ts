import { mkdir, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Announcement, AnnouncementMedia } from '@prisma/client'

// Annonces en fenêtre : texte, lien, plusieurs images / GIF / vidéos. Les fichiers sont sur le disque (storage/announcements/<id>/),
// jamais servis directement par nginx : la route d'API vérifie la session et l'état de l'annonce avant de les envoyer.
export const MAX_MEDIA = 8
export const MAX_BYTES = { image: 8 * 1024 * 1024, gif: 12 * 1024 * 1024, video: 30 * 1024 * 1024 } as const
// Un utilisateur qui a seulement vu l'annonce (sans la fermer ni cliquer) la revoit après ce délai
export const RESHOW_AFTER_MS = 60 * 60_000
// Deux affichages à moins de ce délai comptent pour un seul (deux onglets, un rechargement)
export const VIEW_DEDUPE_MS = 10 * 60_000
export const MAX_EVENTS_PER_USER = 60

export function announcementsDir(): string {
  return resolve(process.env.ANNOUNCEMENTS_DIR ?? resolve(process.cwd(), 'storage/announcements'))
}

export function mediaFolder(announcementId: string): string {
  if (!/^[A-Za-z0-9]+$/.test(announcementId)) throw createError({ statusCode: 400, statusMessage: 'Invalid identifier.' })
  return join(announcementsDir(), announcementId)
}

export async function removeAnnouncementFiles(announcementId: string): Promise<void> {
  await rm(mediaFolder(announcementId), { recursive: true, force: true })
}

export async function ensureFolder(announcementId: string): Promise<string> {
  const folder = mediaFolder(announcementId)
  await mkdir(folder, { recursive: true })
  return folder
}

// ───────────── type de fichier : lu dans les premiers octets, jamais d'après le nom ou l'en-tête envoyés ─────────────

export interface Sniffed { kind: 'image' | 'video', mime: string, ext: string, animated: boolean }

export function sniffMedia(data: Buffer): Sniffed | null {
  if (data.length < 16) return null
  if (data[0] === 0x89 && data.toString('latin1', 1, 4) === 'PNG') return { kind: 'image', mime: 'image/png', ext: 'png', animated: false }
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return { kind: 'image', mime: 'image/jpeg', ext: 'jpg', animated: false }
  if (data.toString('latin1', 0, 4) === 'GIF8') return { kind: 'image', mime: 'image/gif', ext: 'gif', animated: true }
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return { kind: 'image', mime: 'image/webp', ext: 'webp', animated: false }
  if (data.toString('latin1', 4, 8) === 'ftyp') return { kind: 'video', mime: 'video/mp4', ext: 'mp4', animated: false }
  if (data[0] === 0x1a && data[1] === 0x45 && data[2] === 0xdf && data[3] === 0xa3) return { kind: 'video', mime: 'video/webm', ext: 'webm', animated: false }
  return null
}

export function maxBytesFor(type: Sniffed): number {
  return type.kind === 'video' ? MAX_BYTES.video : type.animated ? MAX_BYTES.gif : MAX_BYTES.image
}

// Nom d'origine : lettres, chiffres, points, tirets ; jamais un chemin
export function cleanName(name: string | undefined): string {
  const base = String(name ?? '').split(/[\\/]/).pop() ?? ''
  return base.replace(/[^A-Za-z0-9._ -]/g, '_').slice(0, 80)
}

// ───────────── état ─────────────

export type Phase = 'draft' | 'scheduled' | 'live' | 'ended'

export function phaseOf(row: Pick<Announcement, 'status' | 'startsAt' | 'endsAt'>, now = Date.now()): Phase {
  if (row.status === 'draft') return 'draft'
  if (row.status === 'ended') return 'ended'
  if (row.endsAt && row.endsAt.getTime() <= now) return 'ended'
  if (row.startsAt && row.startsAt.getTime() > now) return 'scheduled'
  return 'live'
}

// Ce que voit un utilisateur
export function publicAnnouncement(row: Announcement, media: AnnouncementMedia[]) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    link: row.linkUrl ? { url: row.linkUrl, label: row.linkLabel || 'Learn more', newTab: row.newTab && row.linkUrl.startsWith('http') } : null,
    media: [...media].sort((a, b) => a.position - b.position).map((item) => ({
      id: item.id,
      kind: item.kind as 'image' | 'video',
      alt: item.alt,
      url: `/api/announcements/${row.id}/media/${item.id}?v=${item.createdAt.getTime()}`,
    })),
  }
}

// Ce que voit l'administration
export function adminAnnouncement(row: Announcement, media: AnnouncementMedia[]) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    linkUrl: row.linkUrl,
    linkLabel: row.linkLabel,
    newTab: row.newTab,
    status: row.status,
    phase: phaseOf(row),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
    audience: row.audience as 'everyone' | 'new',
    newUserDays: row.newUserDays,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    media: [...media].sort((a, b) => a.position - b.position).map((item) => ({
      id: item.id,
      kind: item.kind as 'image' | 'video',
      mime: item.mime,
      bytes: item.bytes,
      name: item.name,
      alt: item.alt,
      position: item.position,
      url: `/api/announcements/${row.id}/media/${item.id}?v=${item.createdAt.getTime()}`,
    })),
  }
}

// Chiffres d'une annonce : qui l'a vue, qui l'a fermée, qui a cliqué
export async function announcementStats(ids: string[]) {
  const stats = new Map<string, { viewers: number, views: number, closed: number, clicked: number, none: number, avgActionMs: number | null }>()
  for (const id of ids) stats.set(id, { viewers: 0, views: 0, closed: 0, clicked: 0, none: 0, avgActionMs: null })
  if (!ids.length) return stats
  const rows = await prisma.announcementView.findMany({ where: { announcementId: { in: ids } }, select: { announcementId: true, views: true, closedAt: true, clickedAt: true, actionMs: true } })
  const times = new Map<string, number[]>()
  for (const row of rows) {
    const item = stats.get(row.announcementId)
    if (!item) continue
    item.viewers++
    item.views += row.views
    if (row.clickedAt) item.clicked++
    else if (row.closedAt) item.closed++
    else item.none++
    if (row.actionMs !== null) times.set(row.announcementId, [...(times.get(row.announcementId) ?? []), row.actionMs])
  }
  for (const [id, list] of times) {
    const item = stats.get(id)
    if (item) item.avgActionMs = Math.round(list.reduce((sum, value) => sum + value, 0) / list.length)
  }
  return stats
}

// ───────────── validation ─────────────

export interface AnnouncementInput {
  title?: string
  body?: string
  linkUrl?: string
  linkLabel?: string
  newTab?: boolean
  startsAt?: Date | null
  endsAt?: Date | null
  audience?: 'everyone' | 'new'
  newUserDays?: number
}

function fail(message: string): never {
  throw createError({ statusCode: 400, statusMessage: message })
}

function optionalDate(value: unknown, field: string): Date | null | undefined {
  if (value === undefined) return undefined
  if (value === null || value === '') return null
  const date = new Date(String(value))
  if (Number.isNaN(date.getTime())) fail(`${field} is not a valid date.`)
  return date
}

export function parseAnnouncementInput(body: Record<string, unknown>, partial: boolean): AnnouncementInput {
  const data: AnnouncementInput = {}
  if (!partial || body.title !== undefined) data.title = text(body.title, 'title', { max: 100, required: true })
  if (!partial || body.body !== undefined) data.body = text(body.body, 'body', { max: 1500 })
  if (!partial || body.linkUrl !== undefined) {
    const url = text(body.linkUrl, 'link', { max: 300 })
    if (!validLink(url)) fail('The link must be a path starting with “/” or an https address.')
    data.linkUrl = url
  }
  if (!partial || body.linkLabel !== undefined) data.linkLabel = text(body.linkLabel, 'link label', { max: 40 })
  if (!partial || body.newTab !== undefined) data.newTab = optionalBool(body.newTab, 'newTab') ?? false
  const startsAt = optionalDate(body.startsAt, 'startsAt')
  const endsAt = optionalDate(body.endsAt, 'endsAt')
  if (!partial || body.audience !== undefined) data.audience = oneOf(body.audience, 'audience', ['everyone', 'new'] as const, 'everyone')
  if (body.newUserDays !== undefined) data.newUserDays = optionalInt(body.newUserDays, 'newUserDays', 1, 365) ?? 14
  if (startsAt !== undefined) data.startsAt = startsAt
  if (endsAt !== undefined) data.endsAt = endsAt
  if (data.startsAt && data.endsAt && data.endsAt <= data.startsAt) fail('The end must come after the start.')
  return data
}
