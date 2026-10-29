// Le site public (https://deplay.fabrich.site) demande à la plateforme la version de l'application et un lien de téléchargement :
// ce sont deux origines différentes, donc CORS. Seules les origines listées (landingOrigins) sont acceptées, uniquement sur /api/app/*,
// avec les cookies (le cookie de visiteur lie le lien au navigateur). Aucune autre route de l'API n'est ouverte à d'autres sites.
export default defineEventHandler((event) => {
  if (!event.path.startsWith('/api/app/')) return
  const origin = getHeader(event, 'origin')
  appendResponseHeader(event, 'vary', 'Origin')
  if (!origin || !landingOrigins().includes(origin)) return

  setResponseHeaders(event, {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '600',
  })
  if (event.method === 'OPTIONS') {
    setResponseStatus(event, 204)
    return ''
  }
})
