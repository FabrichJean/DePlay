import { createReadStream } from 'node:fs'
import type { Stats } from 'node:fs'
import { lstat, mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import { dirname, extname, join, resolve } from 'node:path'
import type { H3Event } from 'h3'
import { sendStream } from 'h3'
import type { Project as ProjectRow } from '@prisma/client'

// ───────────── Buckets : stockage de fichiers d'un compte, géré par un explorateur de fichiers ─────────────
// Un bucket est un projet de type « bucket » ; ses fichiers vivent dans <storage>/buckets/<id du projet>/.
// Rien n'y est jamais exécuté, et l'API ne crée jamais de lien symbolique : tout ce qui n'est pas un fichier ou un dossier est ignoré.

export const BUCKET_MAX_DEPTH = 32
export const BUCKET_MAX_PATH_BYTES = 1024
export const BUCKET_MAX_LISTING = 5000
export const BUCKET_MAX_SEARCH_RESULTS = 300
export const BUCKET_MAX_SEARCH_VISITED = 50000
export const BUCKET_MAX_ZIP_ITEMS = 50
export const BUCKET_MAX_SHARES = 50
const TEXT_PREVIEW_BYTES = 256 * 1024

export function bucketsRoot(): string {
  const configured = useRuntimeConfig().bucketsDir
  return configured ? resolve(configured) : join(dirname(projectStorageRoot()), 'buckets')
}

// Les identifiants de projet sont des cuid : ils ne contiennent ni « / » ni « .. »
export const bucketDir = (id: string): string => join(bucketsRoot(), id)
// Fichiers en cours d'envoi : sur le même disque que les buckets, pour que le renommage final soit atomique
export const uploadsDir = (): string => join(bucketsRoot(), '.uploads')

// ───────────── chemins ─────────────

const CONTROL = /[\u0000-\u001f\u007f]/

export function validateName(name: string): void {
  if (!name || name === '.' || name === '..') throw createError({ statusCode: 400, statusMessage: 'Invalid name.' })
  if (name.includes('/') || name.includes('\\')) throw createError({ statusCode: 400, statusMessage: 'A name cannot contain “/” or “\\”.' })
  if (CONTROL.test(name)) throw createError({ statusCode: 400, statusMessage: 'A name cannot contain control characters.' })
  if (Buffer.byteLength(name) > 255) throw createError({ statusCode: 400, statusMessage: 'This name is too long (255 bytes at most).' })
}

// « /a/b/c.txt » -> ['a', 'b', 'c.txt']. « . » et « .. » ne sont jamais résolus : ils sont refusés.
export function parsePath(input: unknown, { allowEmpty = true } = {}): string[] {
  if (typeof input !== 'string') throw createError({ statusCode: 400, statusMessage: 'Missing path.' })
  if (Buffer.byteLength(input) > BUCKET_MAX_PATH_BYTES) throw createError({ statusCode: 400, statusMessage: 'This path is too long.' })
  const segments = input.normalize('NFC').split('/').filter((segment) => segment !== '')
  for (const segment of segments) validateName(segment)
  if (segments.length > BUCKET_MAX_DEPTH) throw createError({ statusCode: 400, statusMessage: `Folders are nested too deeply (${BUCKET_MAX_DEPTH} levels at most).` })
  if (!allowEmpty && segments.length === 0) throw createError({ statusCode: 400, statusMessage: 'This action needs a file or a folder, not the root.' })
  return segments
}

export const joinPath = (segments: string[]): string => segments.join('/')
export const absolutePath = (bucketId: string, segments: string[]): string => join(bucketDir(bucketId), ...segments)

// Informations sur une entrée. Chaque dossier traversé doit être un vrai dossier : un lien symbolique est refusé.
export async function entryStat(bucketId: string, segments: string[]): Promise<Stats | null> {
  let current = bucketDir(bucketId)
  for (let index = 0; index < segments.length; index++) {
    current = join(current, segments[index])
    const info = await lstat(current).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null
      throw error
    })
    if (!info) return null
    if (info.isSymbolicLink()) throw createError({ statusCode: 400, statusMessage: 'Unsupported entry.' })
    if (index < segments.length - 1 && !info.isDirectory()) return null
    if (index === segments.length - 1) return info
  }
  // La racine du bucket
  return await lstat(current).catch(() => null)
}

// Crée les dossiers manquants ; refuse de passer par un fichier
export async function ensureFolders(bucketId: string, segments: string[]): Promise<void> {
  let current: string[] = []
  for (const segment of segments) {
    current = [...current, segment]
    const info = await entryStat(bucketId, current)
    if (info && !info.isDirectory()) throw createError({ statusCode: 409, statusMessage: `“${segment}” is a file, not a folder.`, data: { code: 'not-a-folder' } })
    if (!info) await mkdir(absolutePath(bucketId, current))
  }
}

// ───────────── types de fichiers ─────────────

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml', heic: 'image/heic',
  pdf: 'application/pdf',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac', aac: 'audio/aac', opus: 'audio/ogg',
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', ogv: 'video/ogg', mkv: 'video/x-matroska',
  txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', tsv: 'text/tab-separated-values', log: 'text/plain', json: 'application/json', yml: 'text/yaml', yaml: 'text/yaml', toml: 'text/plain', ini: 'text/plain', env: 'text/plain',
  html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', ts: 'text/plain', tsx: 'text/plain', jsx: 'text/plain', xml: 'application/xml', xhtml: 'application/xhtml+xml',
  py: 'text/plain', rb: 'text/plain', go: 'text/plain', rs: 'text/plain', java: 'text/plain', c: 'text/plain', h: 'text/plain', cpp: 'text/plain', sh: 'text/plain', sql: 'text/plain', vue: 'text/plain', php: 'text/plain', conf: 'text/plain',
  zip: 'application/zip', gz: 'application/gzip', tar: 'application/x-tar', '7z': 'application/x-7z-compressed', rar: 'application/vnd.rar',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

export function mimeOf(name: string): string {
  return MIME[extname(name).slice(1).toLowerCase()] ?? 'application/octet-stream'
}

export type PreviewKind = 'image' | 'pdf' | 'audio' | 'video' | 'text' | null

// Ce que l'explorateur sait afficher sans le télécharger. Le texte est servi en text/plain : un fichier HTML ou JavaScript ne s'exécute jamais.
export function previewKind(name: string): PreviewKind {
  const mime = mimeOf(name)
  if (mime.startsWith('image/') && mime !== 'image/heic') return 'image'
  if (mime === 'application/pdf') return 'pdf'
  if (mime.startsWith('audio/')) return 'audio'
  if (mime.startsWith('video/') && mime !== 'video/x-matroska') return 'video'
  if (mime.startsWith('text/') || mime === 'application/json' || mime === 'application/xml' || mime === 'application/xhtml+xml') return 'text'
  return null
}

// Types qui peuvent contenir du script ou du balisage actif : jamais affichés « en ligne » tels quels
const ACTIVE = new Set(['text/html', 'application/xhtml+xml', 'application/xml', 'image/svg+xml', 'text/javascript', 'text/css'])

// ───────────── envoi d'un fichier (téléchargement, aperçu, lien public) ─────────────

function parseRange(header: string | undefined, size: number): { start: number, end: number } | 'invalid' | null {
  if (!header) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match || (!match[1] && !match[2])) return 'invalid'
  let start: number
  let end: number
  if (!match[1]) {
    // « -500 » : les 500 derniers octets
    const length = Number(match[2])
    if (length === 0) return 'invalid'
    start = Math.max(0, size - length)
    end = size - 1
  } else {
    start = Number(match[1])
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  }
  if (start >= size || start > end) return 'invalid'
  return { start, end }
}

interface ServeOptions {
  /** Lien public : le contenu peut être intégré par d'autres sites (images, scripts d'une application) et mis en cache un instant */
  publicLink?: boolean
  name: string
  /** attachment : téléchargement ; inline : affichage dans le navigateur quand c'est sans risque */
  disposition: 'attachment' | 'inline'
}

// Réponse HTTP pour un fichier : Range (lecture vidéo, reprise), ETag, et des en-têtes qui empêchent toute exécution de contenu
export async function serveBucketFile(event: H3Event, absolute: string, info: Stats, { name, disposition, publicLink = false }: ServeOptions) {
  const mime = mimeOf(name)
  const kind = previewKind(name)
  // Affichage en ligne : seulement les types sûrs ; le texte et le code sont montrés en text/plain ; le reste est téléchargé
  const inline = disposition === 'inline' && kind !== null
  const contentType = inline && kind === 'text' ? 'text/plain; charset=utf-8' : mime
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')

  setHeader(event, 'Content-Type', contentType)
  setHeader(event, 'Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encoded}`)
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  setHeader(event, 'Referrer-Policy', 'no-referrer')
  setHeader(event, 'Cross-Origin-Resource-Policy', publicLink ? 'cross-origin' : 'same-origin')
  // Un document affiché directement (SVG, texte) n'a ni script, ni formulaire, ni accès aux cookies de la plateforme
  if (inline && (ACTIVE.has(mime) || kind === 'text')) setHeader(event, 'Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:")
  setHeader(event, 'Accept-Ranges', 'bytes')
  setHeader(event, 'Cache-Control', publicLink ? 'public, max-age=60' : 'private, max-age=0, must-revalidate')

  const etag = `W/"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`
  setHeader(event, 'ETag', etag)
  setHeader(event, 'Last-Modified', info.mtime.toUTCString())
  if (getRequestHeader(event, 'if-none-match') === etag) {
    setResponseStatus(event, 304)
    return null
  }

  const range = parseRange(getRequestHeader(event, 'range'), info.size)
  if (range === 'invalid') {
    setHeader(event, 'Content-Range', `bytes */${info.size}`)
    throw createError({ statusCode: 416, statusMessage: 'Range not satisfiable' })
  }
  if (range) {
    setResponseStatus(event, 206)
    setHeader(event, 'Content-Range', `bytes ${range.start}-${range.end}/${info.size}`)
    setHeader(event, 'Content-Length', range.end - range.start + 1)
    return sendStream(event, createReadStream(absolute, { start: range.start, end: range.end }))
  }
  setHeader(event, 'Content-Length', info.size)
  if (event.method === 'HEAD') return null
  return sendStream(event, createReadStream(absolute))
}

export const TEXT_PREVIEW_LIMIT = TEXT_PREVIEW_BYTES

// ───────────── contenu d'un dossier ─────────────

export interface BucketEntry {
  name: string
  type: 'file' | 'folder'
  size: number
  mtime: number
  mime: string | null
  preview: PreviewKind
}

export async function listFolder(bucketId: string, segments: string[]): Promise<{ entries: BucketEntry[], truncated: boolean }> {
  const dir = absolutePath(bucketId, segments)
  const names = await readdir(dir, { withFileTypes: true })
  const entries: BucketEntry[] = []
  let truncated = false
  for (const entry of names) {
    if (entries.length >= BUCKET_MAX_LISTING) { truncated = true; break }
    if (entry.isSymbolicLink()) continue
    const info = await lstat(join(dir, entry.name)).catch(() => null)
    if (!info || (!info.isFile() && !info.isDirectory())) continue
    entries.push({
      name: entry.name,
      type: info.isDirectory() ? 'folder' : 'file',
      size: info.isDirectory() ? 0 : info.size,
      mtime: Math.floor(info.mtimeMs),
      mime: info.isDirectory() ? null : mimeOf(entry.name),
      preview: info.isDirectory() ? null : previewKind(entry.name),
    })
  }
  return { entries, truncated }
}

// Taille d'un dossier ou d'un fichier : octets et nombre de fichiers (les liens symboliques et autres entrées sont ignorés)
export async function treeSize(absolute: string): Promise<{ bytes: number, files: number }> {
  const info = await lstat(absolute).catch(() => null)
  if (!info || info.isSymbolicLink()) return { bytes: 0, files: 0 }
  if (info.isFile()) return { bytes: info.size, files: 1 }
  if (!info.isDirectory()) return { bytes: 0, files: 0 }
  let bytes = 0
  let files = 0
  for (const entry of await readdir(absolute, { withFileTypes: true })) {
    const child = await treeSize(join(absolute, entry.name))
    bytes += child.bytes
    files += child.files
  }
  return { bytes, files }
}

// ───────────── quota et comptabilité ─────────────

const tails = new Map<string, Promise<void>>()

// Une seule modification à la fois par bucket : la vérification du quota et l'écriture ne peuvent pas se croiser
export async function withBucketLock<T>(bucketId: string, work: () => Promise<T>): Promise<T> {
  const previous = tails.get(bucketId) ?? Promise.resolve()
  let release!: () => void
  const mine = new Promise<void>((resolveLock) => { release = resolveLock })
  const tail = previous.then(() => mine)
  tails.set(bucketId, tail)
  await previous
  try {
    return await work()
  } finally {
    release()
    if (tails.get(bucketId) === tail) tails.delete(bucketId)
  }
}

// `need` : « viewer » pour lire (liste, aperçu, téléchargement), « developer » pour modifier (envoi, renommage, liens publics)
export async function loadBucket(event: H3Event, userId: string, id: string | undefined, { allowSuspended = false, need = 'developer' }: { allowSuspended?: boolean, need?: 'viewer' | 'developer' } = {}): Promise<ProjectRow> {
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project || project.type !== 'bucket') throw createError({ statusCode: 404, statusMessage: 'Bucket not found' })
  await assertAccess(project, userId, need)
  // Un bucket suspendu par l'administration ne se lit ni ne s'écrit plus (sa fiche reste visible pour expliquer pourquoi)
  if (!allowSuspended) assertActive(project)
  return project
}

// Refuse si ajouter ces octets dépasse le quota du compte (le contenu des buckets compte comme les sites)
export async function assertQuota(project: ProjectRow, extraBytes: number, extraFiles = 0): Promise<void> {
  const lim = await limitsFor(project.ownerId)
  if (extraFiles > 0 && project.fileCount + extraFiles > lim.maxBucketFiles) {
    throw createError({ statusCode: 413, statusMessage: `A bucket holds ${lim.maxBucketFiles} files at most.`, data: { code: 'too-many-files' } })
  }
  if (extraBytes <= 0) return
  const used = await storageUsed(project.ownerId, project.id)
  if (used + project.sourceBytes + extraBytes > lim.storageQuotaBytes) {
    throw createError({
      statusCode: 413,
      statusMessage: `Storage limit reached: ${formatMegabytes(used + project.sourceBytes)} used of ${formatMegabytes(lim.storageQuotaBytes)}.`,
      data: { code: 'quota' },
    })
  }
}

export async function adjustUsage(projectId: string, bytes: number, files: number): Promise<{ bytes: number, files: number }> {
  if (bytes === 0 && files === 0) {
    const row = await prisma.project.findUnique({ where: { id: projectId }, select: { sourceBytes: true, fileCount: true } })
    return { bytes: row?.sourceBytes ?? 0, files: row?.fileCount ?? 0 }
  }
  const row = await prisma.project.update({
    where: { id: projectId },
    data: { sourceBytes: { increment: bytes }, fileCount: { increment: files } },
    select: { sourceBytes: true, fileCount: true },
  })
  // Une dérive ne doit jamais rendre un compteur négatif
  if (row.sourceBytes < 0 || row.fileCount < 0) {
    const fixed = await prisma.project.update({
      where: { id: projectId },
      data: { sourceBytes: Math.max(0, row.sourceBytes), fileCount: Math.max(0, row.fileCount) },
      select: { sourceBytes: true, fileCount: true },
    })
    return { bytes: fixed.sourceBytes, files: fixed.fileCount }
  }
  return { bytes: row.sourceBytes, files: row.fileCount }
}

const reconciledAt = new Map<string, number>()

// Recompte le contenu réel du bucket et corrige les compteurs s'ils ont dérivé (envoi interrompu, panne). Au plus une fois par 10 minutes.
export async function reconcileUsage(project: ProjectRow, force = false): Promise<{ bytes: number, files: number }> {
  const last = reconciledAt.get(project.id) ?? 0
  if (!force && Date.now() - last < 10 * 60 * 1000) return { bytes: project.sourceBytes, files: project.fileCount }
  reconciledAt.set(project.id, Date.now())
  return await withBucketLock(project.id, async () => {
    const real = await treeSize(bucketDir(project.id))
    if (real.bytes !== project.sourceBytes || real.files !== project.fileCount) {
      await prisma.project.update({ where: { id: project.id }, data: { sourceBytes: real.bytes, fileCount: real.files } })
    }
    return real
  })
}

// Supprime les fichiers d'envoi abandonnés (plus d'une heure)
export async function cleanStaleUploads(): Promise<void> {
  const dir = uploadsDir()
  const names = await readdir(dir).catch(() => [] as string[])
  for (const name of names) {
    const info = await stat(join(dir, name)).catch(() => null)
    if (info && Date.now() - info.mtimeMs > 60 * 60 * 1000) await rm(join(dir, name), { force: true })
  }
}

export async function removeBucket(projectId: string): Promise<void> {
  await rm(bucketDir(projectId), { recursive: true, force: true })
  await prisma.bucketShare.deleteMany({ where: { projectId } })
  reconciledAt.delete(projectId)
}

// Renomme ou déplace une entrée vers un chemin qui n'existe pas : le dossier parent doit exister
export async function moveEntry(bucketId: string, from: string[], to: string[]): Promise<void> {
  await rename(absolutePath(bucketId, from), absolutePath(bucketId, to))
}
