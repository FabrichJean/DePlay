import { rm } from 'node:fs/promises'
import { join } from 'node:path'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = idParam(event)
  const mediaId = idParam(event, 'mediaId')
  const media = await prisma.announcementMedia.findFirst({ where: { id: mediaId, announcementId: id } })
  if (!media) throw createError({ statusCode: 404, statusMessage: 'This file does not exist.' })
  await prisma.announcementMedia.delete({ where: { id: mediaId } })
  await rm(join(mediaFolder(id), media.file), { force: true })
  const announcement = await prisma.announcement.findUnique({ where: { id }, select: { title: true } })
  await audit(event, { action: 'announcement.media.remove', targetType: 'announcement', targetId: id, targetName: announcement?.title ?? '', details: { kind: media.kind, bytes: media.bytes } })
  return { ok: true }
})
