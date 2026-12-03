// Adresses de l'instance vues du navigateur (voir utils/platform-urls.mjs et runtimeConfig.public dans nuxt.config.ts).
// siteBase : préfixe des pages publiques (/docs, /terms…) ; vide quand la console les sert elle-même (développement, instance sans site public).
export function usePlatformUrls() {
  const config = useRuntimeConfig().public
  const siteDomain = String(config.siteDomain || 'localhost')
  const landing = String(config.landingUrl || '').replace(/\/+$/, '')
  const siteBase = import.meta.dev ? '' : landing
  const landingHost = (() => { try { return landing ? new URL(landing).host : '' } catch { return '' } })()
  return { siteDomain, siteBase, landingHost, docsUrl: `${siteBase}/docs`, homeUrl: siteBase || '/' }
}
