import type { Account } from '@prisma/client'

// État d'un compte côté plateforme : suspension et limites propres au compte (table Account, remplie par l'administration)

// Les comptes suspendus sont gardés en mémoire (rafraîchis par un plugin) : requireUser reste synchrone et ne fait pas une requête par appel.
const suspended = new Map<string, string>()
let lastRefresh = 0

export async function refreshSuspended(): Promise<void> {
  const rows = await prisma.account.findMany({ where: { suspendedAt: { not: null } }, select: { userId: true, suspendedReason: true } })
  suspended.clear()
  for (const row of rows) suspended.set(row.userId, row.suspendedReason)
  lastRefresh = Date.now()
}

export function markSuspended(userId: string, reason: string | null): void {
  if (reason === null) suspended.delete(userId)
  else suspended.set(userId, reason)
}

export function suspensionOf(userId: string): { reason: string } | null {
  const reason = suspended.get(userId)
  return reason === undefined ? null : { reason }
}

export function suspendedAccountIds(): string[] {
  return [...suspended.keys()]
}

// Appelé par requireUser : un compte suspendu n'a accès à aucune route de l'API
export function assertNotSuspended(userId: string): void {
  const state = suspensionOf(userId)
  if (!state) return
  throw createError({
    statusCode: 403,
    statusMessage: 'This account is suspended.',
    data: { code: 'account-suspended', reason: state.reason },
  })
}

export function suspensionAge(): number {
  return Date.now() - lastRefresh
}

export function getAccount(userId: string): Promise<Account | null> {
  return prisma.account.findUnique({ where: { userId } })
}

export interface EffectiveLimits {
  storageQuotaBytes: number
  maxWebServicesPerUser: number
  maxShellProjectsPerUser: number
  maxBucketsPerUser: number
  maxBuildsPerUser: number
  maxBucketFileBytes: number
  maxBucketFiles: number
  webServiceMemory: string
  webServiceCpus: string
}

export function effectiveLimits(account: Account | null): EffectiveLimits {
  return {
    storageQuotaBytes: account?.storageQuotaMb != null ? account.storageQuotaMb * 1024 * 1024 : limits.storageQuotaBytes,
    maxWebServicesPerUser: account?.maxWebServices ?? limits.maxWebServicesPerUser,
    maxShellProjectsPerUser: account?.maxShellProjects ?? limits.maxShellProjectsPerUser,
    maxBucketsPerUser: account?.maxBuckets ?? limits.maxBucketsPerUser,
    maxBuildsPerUser: account?.maxBuilds ?? limits.maxBuildsPerUser,
    maxBucketFileBytes: limits.maxBucketFileBytes,
    maxBucketFiles: limits.maxBucketFiles,
    webServiceMemory: limits.webServiceMemory,
    webServiceCpus: limits.webServiceCpus,
  }
}

// Un administrateur (DEPLAY_ADMIN_IDS) n'est jamais limité sur ses propres projets : ni le stockage, ni le nombre
// de web services/shells/buckets/builds, ni la mémoire/CPU de ses web services (voir worker/build-worker.mjs, qui
// applique la même règle aux conteneurs). Ça ne change rien aux limites des autres comptes, y compris celles que
// l'administration leur a fixées depuis /admin.
function unlimitedLimits(): EffectiveLimits {
  return {
    storageQuotaBytes: UNLIMITED,
    maxWebServicesPerUser: UNLIMITED,
    maxShellProjectsPerUser: UNLIMITED,
    maxBucketsPerUser: UNLIMITED,
    maxBuildsPerUser: UNLIMITED,
    maxBucketFileBytes: UNLIMITED,
    maxBucketFiles: UNLIMITED,
    webServiceMemory: 'unlimited',
    webServiceCpus: 'unlimited',
  }
}

// Limites applicables à ce compte : celles de config/limits.json, sauf celles que l'administration a changées pour lui
export async function limitsFor(userId: string | null): Promise<EffectiveLimits> {
  if (userId && isAdminId(userId)) return unlimitedLimits()
  return effectiveLimits(userId ? await getAccount(userId) : null)
}

// Le compte a-t-il le droit d'ouvrir un shell / de créer des liens publics ?
export async function assertCanUseShell(userId: string): Promise<void> {
  const account = await getAccount(userId)
  if (account?.shellDisabled) {
    throw createError({ statusCode: 403, statusMessage: 'Shells are turned off for this account.', data: { code: 'shell-disabled' } })
  }
}

export async function assertCanCreateLinks(userId: string): Promise<void> {
  const account = await getAccount(userId)
  if (account?.linksDisabled) {
    throw createError({ statusCode: 403, statusMessage: 'Public links are turned off for this account.', data: { code: 'links-disabled' } })
  }
}
