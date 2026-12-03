// Cookies imposés par un site publié (« cookie tossing »).
// Un site publié (<projet>.<SITE_DOMAIN>) peut poser, en JavaScript, un cookie pour tout le domaine parent (Domain=<SITE_DOMAIN>).
// Le navigateur l'envoie aussi à la console, à côté du vrai : deux « __session », par exemple, et la session peut sauter ou devenir
// celle d'un autre compte. La console pose ses propres cookies sur son adresse exacte. Quand un nom de cookie arrive en double,
// on efface donc sa copie posée sur les domaines parents, pour chaque chemin qui a pu l'envoyer, puis une page est rechargée.
// Ce fichier passe avant 00.clerk.ts (ordre alphabétique des middlewares).
import type { H3Event } from 'h3'

// Clerk pose lui-même __client_uat sur le domaine parent (lu par ses autres sous-domaines) : on n'y touche pas
const KEEP = /^__client_uat/
// Une seule tentative de rechargement à la fois : pas de boucle si une copie ne peut pas être effacée
const RETRY = 'deplay-cookie-retry'

function duplicatedNames(header: string): string[] {
  const seen = new Set<string>()
  const twice = new Set<string>()
  for (const part of header.split(';')) {
    const name = part.split('=')[0]?.trim()
    if (!name) continue
    if (seen.has(name) && !KEEP.test(name) && name !== RETRY) twice.add(name)
    seen.add(name)
  }
  return [...twice]
}

// ondeplay.example.org -> [example.org] ; jamais le domaine de premier niveau seul
export function parentDomains(host: string): string[] {
  const labels = host.toLowerCase().replace(/:\d+$/, '').split('.').filter(Boolean)
  // Adresse IP : pas de domaine parent
  if (labels.every((label) => /^\d+$/.test(label))) return []
  const parents: string[] = []
  for (let i = 1; i <= labels.length - 2; i++) parents.push(labels.slice(i).join('.'))
  return parents
}

// /projects/abc -> /, /projects, /projects/, /projects/abc : un cookie n'est envoyé que si son chemin préfixe celui de la requête
export function pathPrefixes(path: string): string[] {
  const clean = path.split('?')[0] || '/'
  const segments = clean.split('/').filter(Boolean).slice(0, 6)
  const prefixes = new Set(['/'])
  let current = ''
  for (const segment of segments) {
    current += `/${segment}`
    prefixes.add(current)
    prefixes.add(`${current}/`)
  }
  return [...prefixes]
}

export default defineEventHandler((event: H3Event) => {
  const header = getHeader(event, 'cookie')
  if (!header) return
  const names = duplicatedNames(header)
  if (!names.length) return

  const host = getRequestHost(event, { xForwardedHost: true })
  const domains = parentDomains(host)
  if (!domains.length) return
  for (const name of names) {
    for (const domain of domains) {
      for (const path of pathPrefixes(event.path)) {
        appendResponseHeader(event, 'set-cookie', `${name}=; Domain=${domain}; Path=${path}; Max-Age=0; Secure; SameSite=Lax`)
      }
    }
  }
  console.warn(`[deplay] duplicated cookies cleared for ${host}: ${names.join(', ')}`)

  // Une page : on la recharge, la requête suivante n'aura plus que les vrais cookies. Les appels d'API continuent tels quels.
  const accept = getHeader(event, 'accept') ?? ''
  if (event.method === 'GET' && accept.includes('text/html') && !getCookie(event, RETRY)) {
    appendResponseHeader(event, 'set-cookie', `${RETRY}=1; Path=/; Max-Age=30; Secure; SameSite=Lax; HttpOnly`)
    return sendRedirect(event, event.path, 302)
  }
})
