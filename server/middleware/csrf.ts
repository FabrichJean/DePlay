// Protection contre les requêtes envoyées à l'API depuis un autre site avec les cookies de l'utilisateur.
// Les cookies de session (Clerk) sont posés sur tout *.fabrich.site : un site publié (même domaine, autre origine) pourrait sinon
// déclencher une écriture (POST simple, formulaire) au nom d'un visiteur connecté. Un navigateur envoie toujours Origin (et Sec-Fetch-Site)
// pour une écriture : on refuse celles qui ne viennent pas de la plateforme. Les clients sans navigateur (CLI avec un jeton « dpl_ »,
// scripts) n'utilisent pas de cookie et ne sont pas concernés.
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export default defineEventHandler((event) => {
  if (!UNSAFE.has(event.method) || !event.path.startsWith('/api/')) return
  if (getHeader(event, 'authorization')?.startsWith('Bearer dpl_')) return
  // Le site public demande un lien de téléchargement depuis son propre domaine : origine exacte exigée (voir app-cors.ts)
  if (event.path.startsWith('/api/app/') && landingOrigins().includes(getHeader(event, 'origin') ?? '')) return

  const site = getHeader(event, 'sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'none') {
    throw createError({ statusCode: 403, statusMessage: 'Cross-site requests are not allowed.' })
  }
  const origin = getHeader(event, 'origin')
  if (origin) {
    const host = getHeader(event, 'x-forwarded-host') ?? getHeader(event, 'host')
    let originHost = ''
    try { originHost = new URL(origin).host } catch { /* origine illisible : refusée plus bas */ }
    if (!originHost || originHost !== host) {
      throw createError({ statusCode: 403, statusMessage: 'Cross-site requests are not allowed.' })
    }
  }
})
