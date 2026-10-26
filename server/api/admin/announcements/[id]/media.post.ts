import { writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'

// Ajoute un fichier (image, GIF ou vidéo) à une annonce, en dernier. Le type est lu dans le fichier ; taille et nombre sont bornés.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const row = await prisma.announcement.findUnique({ where: { id }, select: { id: true, title: true } })
  if (!row) throw createError({ statusCode: 404, statusMessage: 'This announcement does not exist.' })

  const parts = (await readMultipartFormData(event)) ?? []
  const file = parts.find((part) => part.name === 'file' && part.data)
  if (!file) throw createError({ statusCode: 400, statusMessage: 'Missing file.' })
  const alt = text(parts.find((part) => part.name === 'alt')?.data?.toString('utf8'), 'alt', { max: 200 })

  const type = sniffMedia(file.data)
  if (!type) throw createError({ statusCode: 400, statusMessage: 'This file is not supported. Use PNG, JPEG, WebP, GIF, MP4 or WebM.' })
  if (file.data.length > maxBytesFor(type)) throw createError({ statusCode: 413, statusMessage: `This file is too large (${Math.round(maxBytesFor(type) / 1048576)} MB at most for ${type.animated ? 'a GIF' : type.kind === 'video' ? 'a video' : 'an image'}).` })

  const existing = await prisma.announcementMedia.findMany({ where: { announcementId: id }, select: { position: true } })
  if (existing.length >= MAX_MEDIA) throw createError({ statusCode: 400, statusMessage: `An announcement holds ${MAX_MEDIA} files at most.` })

  const folder = await ensureFolder(id)
  const stored = `${randomBytes(8).toString('hex')}.${type.ext}`
  await writeFile(join(folder, stored), file.data)
  const media = await prisma.announcementMedia.create({
    data: { announcementId: id, position: existing.reduce((max, item) => Math.max(max, item.position + 1), 0), kind: type.kind, mime: type.mime, file: stored, bytes: file.data.length, name: cleanName(file.filename), alt },
  })
  await audit(event, { action: 'announcement.media.add', targetType: 'announcement', targetId: id, targetName: row.title, details: { kind: type.kind, mime: type.mime, bytes: media.bytes } })
  return { id: media.id }
})
