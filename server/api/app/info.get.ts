// Ce que le site public affiche avant le clic : version proposée, taille, empreinte, et ce qu'il faut pour obtenir un lien.
// Ouvert à tous (CORS : voir server/middleware/app-cors.ts). Ne contient aucun lien.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  const [settings, release] = await Promise.all([getAppSettings(), publishedRelease()])
  const signedIn = Boolean(event.context.auth?.()?.userId)
  return {
    available: settings.enabled && release !== null,
    requireAccount: settings.requireAccount,
    signedIn,
    linkMinutes: settings.linkMinutes,
    release: release ? releaseSummary(release) : null,
  }
})
