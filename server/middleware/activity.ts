import { actorOf, pushActivity, redact } from '../utils/activity'

// Journal d'activité : une ligne par requête de la console (API et pages), écrite quand la réponse est terminée.
// On n'enregistre ni les en-têtes, ni les corps de requête, ni les valeurs des paramètres d'URL (qui peuvent porter un secret).
const STATIC = /^\/(_nuxt|__nuxt|_ipx|_fonts|__nuxt_error)\/|\.(?:js|mjs|css|map|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|txt|xml|webmanifest|json)$/i

export default defineEventHandler((event) => {
  const url = event.path
  const path = url.split('?')[0]
  if (STATIC.test(path) || path === '/favicon.ico') return

  const isApi = path.startsWith('/api/')
  const method = event.method
  // Navigations : seulement les pages (GET qui attend du HTML)
  if (!isApi && !(method === 'GET' && (getHeader(event, 'accept') ?? '').includes('text/html'))) return

  const startedAt = Date.now()
  const res = event.node.res
  res.once('close', () => {
    try {
      const actor = actorOf(event)
      const query = Object.keys(getQuery(event)).slice(0, 20)
      const details: Record<string, unknown> = {}
      if (query.length) details.query = query
      if (!res.writableFinished) details.aborted = true
      const referer = getHeader(event, 'referer')
      if (referer) {
        try { details.from = new URL(referer).pathname } catch { /* adresse illisible */ }
      }
      pushActivity({
        ...actor,
        kind: isApi ? 'request' : 'page',
        action: isApi ? 'http.request' : 'page.view',
        method,
        path: path.slice(0, 300),
        status: res.statusCode,
        durationMs: Date.now() - startedAt,
        details: JSON.stringify(redact(details)),
        ip: clientIp(event),
        userAgent: (getHeader(event, 'user-agent') ?? '').slice(0, 300),
      })
    } catch (error) {
      console.warn(`activity log skipped: ${(error as Error).message}`)
    }
  })
})
