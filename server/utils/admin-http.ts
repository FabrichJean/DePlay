import type { H3Event } from 'h3'

// Lecture et validation des requêtes d'administration : rien n'est cru tel quel, tout est borné.
export type Body = Record<string, unknown>

export async function adminBody(event: H3Event): Promise<Body> {
  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'The request body is not valid JSON.' })
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw createError({ statusCode: 400, statusMessage: 'A JSON object is expected.' })
  }
  return body as Body
}

// Identifiants de la plateforme (cuid) ou de Clerk (user_…) : lettres, chiffres, tiret et soulignement seulement
export function idParam(event: H3Event, name = 'id'): string {
  const value = getRouterParam(event, name) ?? ''
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(value)) throw createError({ statusCode: 400, statusMessage: 'Invalid identifier.' })
  return value
}

export function text(value: unknown, field: string, { max = 500, required = false }: { max?: number, required?: boolean } = {}): string {
  if (value === undefined || value === null || value === '') {
    if (required) throw createError({ statusCode: 400, statusMessage: `${field} is required.` })
    return ''
  }
  if (typeof value !== 'string') throw createError({ statusCode: 400, statusMessage: `${field} must be text.` })
  const trimmed = value.trim()
  if (required && !trimmed) throw createError({ statusCode: 400, statusMessage: `${field} is required.` })
  if (trimmed.length > max) throw createError({ statusCode: 400, statusMessage: `${field} is too long (${max} characters at most).` })
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(trimmed)) throw createError({ statusCode: 400, statusMessage: `${field} contains control characters.` })
  return trimmed
}

// Entier optionnel : undefined si absent, null pour « valeur par défaut » (efface la limite), sinon un entier borné
export function optionalInt(value: unknown, field: string, min: number, max: number): number | null | undefined {
  if (value === undefined) return undefined
  if (value === null || value === '') return null
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(number) || number < min || number > max) {
    throw createError({ statusCode: 400, statusMessage: `${field} must be a whole number between ${min} and ${max}.` })
  }
  return number
}

export function optionalBool(value: unknown, field: string): boolean | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'boolean') throw createError({ statusCode: 400, statusMessage: `${field} must be true or false.` })
  return value
}

export function oneOf<T extends string>(value: unknown, field: string, allowed: readonly T[], fallback?: T): T {
  if ((value === undefined || value === '') && fallback !== undefined) return fallback
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw createError({ statusCode: 400, statusMessage: `${field} must be one of: ${allowed.join(', ')}.` })
  }
  return value as T
}

// Action destructrice : l'administrateur doit retaper le nom exact de la cible (vérifié ici, pas seulement dans l'interface)
export function requireConfirmation(body: Body, expected: string): void {
  if (!expected || body.confirm !== expected) {
    throw createError({ statusCode: 400, statusMessage: `Confirmation does not match. Type “${expected}” to confirm.`, data: { code: 'confirmation' } })
  }
}

export interface Page {
  page: number
  pageSize: number
  skip: number
}

export function pageOf(event: H3Event, defaultSize = 25): Page {
  const query = getQuery(event)
  const page = Math.max(1, Math.min(10_000, Number.parseInt(String(query.page ?? '1'), 10) || 1))
  const pageSize = Math.max(1, Math.min(100, Number.parseInt(String(query.pageSize ?? defaultSize), 10) || defaultSize))
  return { page, pageSize, skip: (page - 1) * pageSize }
}

export function queryText(event: H3Event, name: string, max = 100): string {
  const value = getQuery(event)[name]
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

export function queryChoice<T extends string>(event: H3Event, name: string, allowed: readonly T[], fallback: T): T {
  const value = getQuery(event)[name]
  return typeof value === 'string' && allowed.includes(value as T) ? (value as T) : fallback
}
