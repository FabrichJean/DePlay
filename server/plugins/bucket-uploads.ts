// Les envois interrompus laissent des fichiers temporaires : on les nettoie au démarrage, puis toutes les heures
export default defineNitroPlugin(() => {
  const clean = () => { cleanStaleUploads().catch(() => {}) }
  clean()
  setInterval(clean, 60 * 60 * 1000).unref()
})
