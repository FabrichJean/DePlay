import { flushActivity } from '../utils/activity'

// À l'arrêt du serveur, on écrit les lignes encore en attente
export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('close', async () => { await flushActivity() })
})
