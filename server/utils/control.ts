// Ordres donnés au worker et au serveur de shell. L'application ne leur parle pas directement : elle écrit une commande en base,
// le processus la lit (toutes les 2 secondes), l'exécute et note le résultat. L'application attend ce résultat un instant.
export type ControlTarget = 'worker' | 'shell'

export interface CommandResult {
  ok: boolean
  result: string
  /** Le processus n'a pas répondu à temps (arrêté ou occupé) : la commande reste en attente et s'exécutera à son retour */
  timedOut: boolean
}

const WAIT_MS = 8000

export async function sendCommand(target: ControlTarget, action: string, args: Record<string, unknown>, requestedBy: string): Promise<CommandResult> {
  const command = await prisma.controlCommand.create({ data: { target, action, args: JSON.stringify(args), requestedBy } })
  const deadline = Date.now() + WAIT_MS
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250))
    const row = await prisma.controlCommand.findUnique({ where: { id: command.id } })
    if (row?.doneAt) return { ok: row.ok === true, result: row.result, timedOut: false }
  }
  return { ok: false, result: 'The process did not answer in time. The command stays queued.', timedOut: true }
}

// Commandes jamais exécutées au-delà d'une heure : retirées (le processus était arrêté)
export async function sweepCommands(): Promise<void> {
  await prisma.controlCommand.deleteMany({ where: { OR: [{ doneAt: null, createdAt: { lt: new Date(Date.now() - 60 * 60_000) } }, { doneAt: { lt: new Date(Date.now() - 7 * 24 * 60 * 60_000) } }] } })
}

export interface Snapshot<T> {
  data: T | null
  updatedAt: Date | null
  /** Vivant : mis à jour il y a moins de 20 secondes */
  alive: boolean
}

export async function readSnapshot<T>(key: 'worker' | 'shell'): Promise<Snapshot<T>> {
  const row = await prisma.runtimeSnapshot.findUnique({ where: { key } })
  if (!row) return { data: null, updatedAt: null, alive: false }
  let data: T | null = null
  try { data = JSON.parse(row.data) as T } catch { data = null }
  return { data, updatedAt: row.updatedAt, alive: Date.now() - row.updatedAt.getTime() < 20_000 }
}

// Même ordre, sans attendre le résultat (l'action n'a pas besoin d'être confirmée avant de répondre)
export async function queueCommand(target: ControlTarget, action: string, args: Record<string, unknown>, requestedBy: string): Promise<void> {
  await prisma.controlCommand.create({ data: { target, action, args: JSON.stringify(args), requestedBy } })
}
