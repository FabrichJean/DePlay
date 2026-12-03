import { randomBytes } from 'node:crypto'
import type { CustomDomain } from '@prisma/client'
import { challengeName, challengeValue } from '../../worker/domains.mjs'
import { siteDomain } from '../../utils/platform-urls.mjs'

// Domaines personnalisés : validation de ce que l'utilisateur saisit (même règle que deploy/domain-route.sh, qui la refait côté root)
const PLATFORM_DOMAIN = siteDomain()

export function normalizeDomain(raw: unknown): string {
  const text = typeof raw === 'string' ? raw.trim().toLowerCase().replace(/\.$/, '') : ''
  const domain = text.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  const fail = (message: string): never => { throw createError({ statusCode: 400, statusMessage: message, data: { errors: { domain: message } } }) }

  if (!domain) fail('Enter a domain, for example monsite.com.')
  if (domain.length > 253 || /[^a-z0-9.-]/.test(domain) || /(^[.-])|([.-]$)|\.\.|\.-|-\./.test(domain)) fail('This is not a valid domain name. Use letters, digits and dashes, for example monsite.com (accented names: use their xn-- form).')
  const labels = domain.split('.')
  if (labels.length < 2 || labels.some((label) => !label || label.length > 63)) fail('Enter a full domain name, for example monsite.com.')
  const last = labels[labels.length - 1]
  if (!(/^[a-z]{2,63}$/.test(last) || /^xn--[a-z0-9-]+$/.test(last))) fail('The domain extension (.com, .org…) is not valid.')
  if (domain === PLATFORM_DOMAIN || domain.endsWith(`.${PLATFORM_DOMAIN}`)) fail(`${PLATFORM_DOMAIN} addresses are managed by the platform. Use your own domain.`)
  return domain
}

export const newDomainToken = (): string => randomBytes(16).toString('hex')

export function domainView(row: CustomDomain) {
  return {
    id: row.id,
    domain: row.domain,
    status: row.status as 'pending' | 'issuing' | 'active' | 'error',
    detail: row.detail,
    txtName: challengeName(row.domain),
    txtValue: challengeValue(row.token),
    certExpiresAt: row.certExpiresAt?.toISOString() ?? null,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function loadDomainProject(event: Parameters<typeof currentUserId>[0], { write }: { write: boolean }) {
  const userId = currentUserId(event)
  const id = getRouterParam(event, 'id')
  const project = id ? await prisma.project.findUnique({ where: { id } }) : null
  if (!project) throw createError({ statusCode: 404, statusMessage: 'Project not found' })
  await assertAccess(project, userId, write ? 'owner' : 'viewer')
  if (project.type !== 'website' && project.type !== 'webservice') throw createError({ statusCode: 400, statusMessage: 'Only websites and web services can have a custom domain.' })
  if (write) assertActive(project)
  return project
}

// Ce que le worker publie sur lui-même : domaines prêts ou non, adresses du serveur à donner à l'utilisateur
export async function domainSupport(): Promise<{ ready: boolean, detail: string, ips: { v4: string[], v6: string[] } }> {
  const snapshot = await readSnapshot<{ domains?: { ready: boolean, detail: string, ips: { v4: string[], v6: string[] } } }>('worker')
  const info = snapshot.data?.domains
  return { ready: Boolean(snapshot.alive && info?.ready), detail: info?.detail ?? 'The build worker is not running.', ips: info?.ips ?? { v4: [], v6: [] } }
}
