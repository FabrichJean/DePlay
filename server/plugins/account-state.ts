// Charge la liste des comptes suspendus au démarrage, puis la rafraîchit : une suspension décidée depuis un autre processus
// (ou une copie de l'application) s'applique en quelques secondes.
export default defineNitroPlugin(async () => {
  await refreshSuspended().catch((error) => console.warn(`could not load suspended accounts: ${error.message}`))
  setInterval(() => { refreshSuspended().catch(() => {}) }, 5000).unref()
})
