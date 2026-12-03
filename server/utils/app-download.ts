import { createHash, randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import { unzipSync } from 'fflate'
import type { H3Event } from 'h3'
import type { AppLink, AppRelease } from '@prisma/client'
import { landingUrl } from '../../utils/platform-urls.mjs'

// Téléchargement de l'application mobile depuis le site public.
//
// Le visiteur demande un lien (POST /api/app/link depuis https://deplay.fabrich.site) ; le serveur lui en émet un nouveau à chaque demande :
//   https://ondeplay.fabrich.site/dl/<jeton>
// Ce lien n'est jamais fixe : jeton aléatoire (seule son empreinte est stockée), valable peu de temps, pour un nombre limité de
// téléchargements, et seulement pour la session de navigateur qui l'a demandé (cookie de visiteur). Copié dans un autre navigateur,
// il est refusé. L'administration (pages/admin/android.vue) dépose les versions, règle ces limites et suit chaque lien.

export const MAX_APK_BYTES = 150 * 1024 * 1024
export const PLATFORM = 'android'
export const VISITOR_COOKIE = 'dpl_vs'
const VISITOR_TTL_S = 12 * 60 * 60

export function appReleasesDir(): string {
  return resolve(process.env.APP_RELEASES_DIR ?? resolve(process.cwd(), 'storage/app-releases'))
}

export function releasePath(file: string): string {
  if (!/^[a-f0-9]{16,64}\.apk$/.test(file)) throw createError({ statusCode: 400, statusMessage: 'Invalid file name.' })
  return resolve(appReleasesDir(), file)
}

export const sha256 = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex')

// Sites publics autorisés à demander un lien depuis le navigateur d'un visiteur (CORS). En local, la page vit sur la même origine que l'API.
export function landingOrigins(): string[] {
  const configured = (process.env.DEPLAY_LANDING_ORIGINS ?? landingUrl()).split(',').map((item) => item.trim()).filter(Boolean)
  return import.meta.dev ? [...configured, 'http://localhost:3000'] : configured
}

// ───────────── session de visiteur ─────────────

// Cookie aléatoire posé par la plateforme (HttpOnly, 12 h) : il identifie le navigateur qui a demandé le lien, sans compte. Seule son empreinte est stockée.
export function visitorSession(event: H3Event, create: boolean): { hash: string } | null {
  const existing = getCookie(event, VISITOR_COOKIE)
  if (existing && /^[A-Za-z0-9_-]{24,64}$/.test(existing)) return { hash: sha256(existing) }
  if (!create) return null
  const raw = randomBytes(24).toString('base64url')
  setCookie(event, VISITOR_COOKIE, raw, { httpOnly: true, secure: !import.meta.dev, sameSite: 'lax', path: '/', maxAge: VISITOR_TTL_S })
  return { hash: sha256(raw) }
}

// ───────────── limites de débit (mémoire du processus : un seul processus tourne) ─────────────

const hits = new Map<string, number[]>()

/** true si la limite est dépassée ; la tentative est comptée dans tous les cas */
export function overLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now()
  const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs)
  recent.push(now)
  hits.set(key, recent)
  if (hits.size > 8000) for (const [name, times] of hits) if (times.every((time) => now - time > windowMs)) hits.delete(name)
  return recent.length > max
}

// ───────────── versions ─────────────

export const publishedRelease = () => prisma.appRelease.findFirst({ where: { platform: PLATFORM, published: true }, orderBy: { publishedAt: 'desc' } })

export type LinkState = 'active' | 'downloaded' | 'completed' | 'expired' | 'revoked' | 'exhausted'

export function linkState(link: Pick<AppLink, 'expiresAt' | 'revokedAt' | 'downloads' | 'completedAt'>, maxDownloads: number): LinkState {
  if (link.revokedAt) return 'revoked'
  if (link.completedAt) return 'completed'
  if (link.expiresAt < new Date()) return 'expired'
  if (link.downloads >= maxDownloads) return 'exhausted'
  return link.downloads > 0 ? 'downloaded' : 'active'
}

/** Description publique d'une version (page d'accueil du site) */
export function releaseSummary(release: AppRelease) {
  return { version: release.versionName, versionCode: release.versionCode, bytes: release.bytes, sha256: release.sha256, notes: release.notes, publishedAt: release.publishedAt?.toISOString() ?? null }
}

// ───────────── fichier APK ─────────────

// Un APK est un ZIP qui contient AndroidManifest.xml (XML binaire) et une signature (bloc « APK Sig Block 42 » du schéma v2/v3, ou META-INF/*.RSA pour v1).
// Un fichier non signé ne s'installe pas : on le refuse tout de suite plutôt que de laisser un lien cassé en ligne.
export function inspectApk(data: Buffer): string | null {
  if (data.length < 1024) return 'This file is too small to be an APK.'
  if (data.toString('latin1', 0, 4) !== 'PK\u0003\u0004') return 'This is not an APK (not a ZIP archive).'
  let manifest: Uint8Array | undefined
  let v1Signature = false
  try {
    const entries = unzipSync(new Uint8Array(data), { filter: (file) => {
      if (/^META-INF\/[^/]+\.(RSA|DSA|EC)$/i.test(file.name)) v1Signature = true
      return file.name === 'AndroidManifest.xml'
    } })
    manifest = entries['AndroidManifest.xml']
  } catch {
    return 'This archive is damaged or cannot be read.'
  }
  if (!manifest) return 'This archive has no AndroidManifest.xml: it is not an Android app.'
  // XML binaire Android : en-tête 0x0003 (RES_XML_TYPE)
  if (manifest[0] !== 0x03 || manifest[1] !== 0x00) return 'AndroidManifest.xml is not in the compiled format an APK needs.'
  const signed = data.includes('APK Sig Block 42') || v1Signature
  if (!signed) return 'This APK is not signed: Android would refuse to install it.'
  return null
}

export function downloadName(versionName: string): string {
  return `deplay-${versionName.replace(/[^A-Za-z0-9._-]/g, '_')}.apk`
}

// ───────────── émission d'un lien ─────────────

export async function issueDownloadLink(event: H3Event) {
  const settings = await getAppSettings()
  if (!settings.enabled) throw createError({ statusCode: 503, statusMessage: 'The app download is turned off for now.' })
  const release = await publishedRelease()
  if (!release) throw createError({ statusCode: 404, statusMessage: 'No version of the app is available yet.' })

  const auth = event.context.auth?.()
  const userId = (auth?.userId as string | undefined) ?? ''
  if (settings.requireAccount && !userId) {
    throw createError({ statusCode: 401, statusMessage: 'Sign in to Deplay to download the app.', data: { code: 'sign-in' } })
  }

  const ip = clientIp(event)
  if (overLimit(`app-link-ip:${ip}`, settings.linksPerIpPerHour, 60 * 60_000)) {
    securitySignal('app.link-flood', ip, { threshold: 3, windowMs: 60 * 60_000, severity: 'low', title: 'Heavy use of the app download link generator', detail: `${ip} keeps hitting the hourly limit for app download links.`, data: { ip } })
    throw createError({ statusCode: 429, statusMessage: 'Too many download links requested. Try again in a while.' })
  }
  const session = visitorSession(event, true)!
  if (overLimit(`app-link-session:${session.hash}`, 6, 10 * 60_000)) {
    throw createError({ statusCode: 429, statusMessage: 'You asked for several links in a row. Use the last one, or wait a few minutes.' })
  }

  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + settings.linkMinutes * 60_000)
  const link = await prisma.appLink.create({
    data: { releaseId: release.id, tokenHash: sha256(token), sessionId: session.hash, userId, ip, agent: (getHeader(event, 'user-agent') ?? '').slice(0, 300), expiresAt },
  })
  const origin = process.env.DEPLAY_APP_URL ?? getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin
  return { id: link.id, url: `${origin}/dl/${token}`, expiresAt: expiresAt.toISOString(), fileName: release.fileName, version: release.versionName, bytes: release.bytes, sha256: release.sha256 }
}

// Nettoyage quotidien : les liens de plus de 180 jours sortent du suivi (le journal d'audit des actions d'administration reste, lui, intact)
export async function pruneAppLinks(): Promise<void> {
  // Les liens créés par un administrateur ne sont pas purgés : ils peuvent durer des mois ou ne jamais expirer
  await prisma.appLink.deleteMany({ where: { shared: false, createdAt: { lt: new Date(Date.now() - 180 * 24 * 60 * 60_000) } } })
}
