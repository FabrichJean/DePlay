// Lecture incrémentale d'un fichier (même principe que deploy/sentinel/sentinel.mjs côté sentinelle), mais l'avancement
// est gardé dans la base plutôt que dans un fichier d'état : plus robuste à un redémarrage de ce service précis.
// Au tout premier passage sur un fichier, on part du début : on veut tout l'historique déjà présent, pas seulement
// ce qui arrivera après (voir CONTEXT ci-dessous pour pourquoi c'est important ici).
import { closeSync, fstatSync, openSync, readSync } from 'node:fs'
import { prisma } from './db'

export async function readNewLines(path: string, { max = 8 * 1024 * 1024 }: { max?: number } = {}): Promise<string[]> {
  const state = await prisma.ingestState.findUnique({ where: { path } })
  let fd: number | undefined
  try {
    fd = openSync(path, 'r')
    const info = fstatSync(fd)
    let pos: number
    if (!state) pos = 0 // premier passage : on relit tout l'historique déjà là, voir le commentaire en tête de fichier
    else if (state.ino !== info.ino || info.size < state.pos) pos = 0 // fichier remplacé (rotation) ou raccourci
    else pos = state.pos
    const length = Math.min(Math.max(0, info.size - pos), max)
    const buffer = Buffer.alloc(length)
    if (length > 0) readSync(fd, buffer, 0, length, pos)
    const text = (state?.carry ?? '') + buffer.toString('utf8')
    const lines = text.split('\n')
    const carry = lines.pop() ?? ''
    await prisma.ingestState.upsert({
      where: { path },
      create: { path, ino: Number(info.ino), pos: pos + length, carry: carry.slice(0, 8192) },
      update: { ino: Number(info.ino), pos: pos + length, carry: carry.slice(0, 8192) },
    })
    return lines.filter(Boolean)
  } catch {
    return [] // fichier absent (sentinelle ou honeypot pas encore installé, ou arrêté) : rien à lire pour l'instant
  } finally {
    if (fd !== undefined) try { closeSync(fd) } catch { /* déjà fermé */ }
  }
}
