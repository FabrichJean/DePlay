// Ingestion en continu des sources root (sentinelle, honeypot), protégée contre le chevauchement.
import { ingestAll } from '../utils/ingest'
import { pruneOld } from '../utils/prune'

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
  every(8_000, 'ingest', ingestAll)
  every(24 * 3_600_000, 'cleanup', pruneOld)
})
