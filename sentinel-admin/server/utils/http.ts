// Petits utilitaires de requête (mêmes règles que server/utils/admin-http.ts côté Deplay, copiés pour rester indépendant)
import type { H3Event } from 'h3'

export interface Page { page: number, pageSize: number, skip: number }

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
