import { copyFile, readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { join, resolve } from 'node:path'

// Images et GIFs de l'annonce de bienvenue par défaut (`welcomedefault`, créée par la migration `announcement_audience`).
// Les fichiers sont versionnés dans deploy/welcome/ (avec manifest.json : ordre et description de chacun) ; au démarrage, une seule fois,
// ils sont copiés dans le stockage des annonces. Si l'administration a déjà ajouté ses propres fichiers, ou retire ceux-ci, rien n'est rejoué.
const ID = 'welcomedefault'
const MARK = 'welcomeMedia'

export async function seedWelcomeMedia(): Promise<number> {
  if ((await getSetting<{ done?: boolean }>(MARK, {})).done) return 0
  const announcement = await prisma.announcement.findUnique({ where: { id: ID }, select: { id: true } })
  if (!announcement) return 0

  const dir = resolve(process.cwd(), 'deploy/welcome')
  let manifest: { file: string, alt: string }[]
  try { manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')) } catch { return 0 }

  let added = 0
  if (!(await prisma.announcementMedia.count({ where: { announcementId: ID } }))) {
    const folder = await ensureFolder(ID)
    for (const [position, item] of manifest.slice(0, MAX_MEDIA).entries()) {
      const source = join(dir, item.file.replace(/[^A-Za-z0-9._-]/g, ''))
      const data = await readFile(source)
      const type = sniffMedia(data)
      if (!type || data.length > maxBytesFor(type)) continue
      const stored = `${randomBytes(8).toString('hex')}.${type.ext}`
      await copyFile(source, join(folder, stored))
      await prisma.announcementMedia.create({ data: { announcementId: ID, position, kind: type.kind, mime: type.mime, file: stored, bytes: data.length, name: cleanName(item.file), alt: item.alt.slice(0, 200) } })
      added++
    }
  }
  await setSetting(MARK, { done: true }, 'system')
  return added
}

export default defineNitroPlugin(() => {
  if (process.env.DEPLAY_BACKGROUND === '0') return
  setTimeout(() => { seedWelcomeMedia().catch((error) => console.warn(`welcome media failed: ${(error as Error).message}`)) }, 5_000).unref()
})
