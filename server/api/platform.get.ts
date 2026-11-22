import { mailConfigured } from '../../worker/notify.mjs'

// État de la plateforme vu par l'utilisateur connecté : annonce de l'administration, pauses en cours, suspension de son compte.
// Seule route d'API qui répond aussi à un compte suspendu (pour lui expliquer pourquoi il est bloqué).
export default defineEventHandler(async (event) => {
  const userId = (event.context.auth?.()?.userId as string | undefined) ?? event.context.apiToken?.userId ?? null
  const [announcement, controls, admin, news] = await Promise.all([
    getAnnouncement(),
    getControls(),
    userId ? isAdmin(event, userId) : false,
    publicNews(),
  ])
  const session = event.context.auth?.()
  // Cette route répond aussi à un compte suspendu : sa session est donc notée ici, pas seulement par requireSessionUser
  if (session?.userId) touchSession(event, session)
  const suspension = userId ? suspensionOf(userId) : null
  const effective = await limitsFor(userId)

  setResponseHeader(event, 'cache-control', 'no-store')
  return {
    announcement: announcement.enabled && announcement.text ? { level: announcement.level, text: announcement.text } : null,
    paused: {
      builds: controls.buildsPaused,
      shells: controls.shellsPaused,
      uploads: controls.uploadsPaused,
      message: controls.message,
    },
    suspended: suspension ? { reason: suspension.reason } : null,
    admin,
    // Nouveautés de la barre latérale (publiées seulement), gérées dans l'administration
    news,
    // L'envoi d'e-mails dépend de la configuration SMTP du serveur ; le webhook est toujours disponible
    notifications: { email: mailConfigured() },
    // Limites de ce compte (celles de config/limits.json, sauf décision de l'administration)
    limits: {
      storageQuotaBytes: effective.storageQuotaBytes,
      maxWebServices: effective.maxWebServicesPerUser,
      maxShellProjects: effective.maxShellProjectsPerUser,
      maxBuckets: effective.maxBucketsPerUser,
      maxBuilds: effective.maxBuildsPerUser,
      webServiceMemory: effective.webServiceMemory,
      webServiceCpus: effective.webServiceCpus,
    },
  }
})
