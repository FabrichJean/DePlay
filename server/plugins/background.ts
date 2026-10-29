// Tâches de fond de l'application : envoi des notifications, surveillance des sites, alertes de la plateforme.
// Un seul processus de l'application tourne (pm2) ; chaque tâche est protégée contre le chevauchement et ne lève jamais d'erreur.
function every(ms: number, name: string, task: () => Promise<unknown>) {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try { await task() } catch (error) { console.warn(`${name} failed: ${(error as Error).message}`) } finally { running = false }
  }
  setInterval(tick, ms).unref()
}

export default defineNitroPlugin(() => {
  if (process.env.DEPLAY_BACKGROUND === '0') return
  every(10_000, 'notifications', () => processQueue(prisma))
  // Première vérification un peu après le démarrage, puis chaque minute
  setTimeout(() => every(60_000, 'uptime checks', runUptimeChecks), 30_000).unref()
  setTimeout(() => every(60_000, 'platform alerts', runPlatformAlerts), 45_000).unref()
  every(6 * 60 * 60_000, 'monitoring cleanup', pruneMonitoring)
  every(24 * 60 * 60_000, 'session history cleanup', pruneSessions)
  every(24 * 60 * 60_000, 'app download links cleanup', pruneAppLinks)
  // Surveillance de sécurité : constats de la sentinelle du serveur, signaux de l'application, contrôles périodiques, résumé et nettoyage
  every(10_000, 'security ingest', ingestSentinel)
  every(30_000, 'security signals', flushSignals)
  setTimeout(() => every(5 * 60_000, 'security checks', runAppChecks), 90_000).unref()
  setTimeout(() => every(6 * 60 * 60_000, 'security digest', securityDigest), 10 * 60_000).unref()
  every(24 * 60 * 60_000, 'security cleanup', securityMaintenance)
})
