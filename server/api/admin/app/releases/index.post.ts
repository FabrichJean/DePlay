import { randomBytes } from 'node:crypto'
import { mkdir, rm, writeFile } from 'node:fs/promises'

// Dépose une version de l'application (APK). Le fichier est vérifié (archive Android signée), son empreinte SHA-256 est calculée ici :
// c'est celle que le site public affiche pour que chacun puisse contrôler ce qu'il a téléchargé.
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const parts = (await readMultipartFormData(event)) ?? []
  const file = parts.find((part) => part.name === 'file' && part.data)
  if (!file) throw createError({ statusCode: 400, statusMessage: 'Missing file.' })
  const field = (name: string) => parts.find((part) => part.name === name)?.data?.toString('utf8')

  const versionName = text(field('versionName'), 'Version name', { max: 32, required: true })
  if (!/^[0-9A-Za-z][0-9A-Za-z._+-]*$/.test(versionName)) throw createError({ statusCode: 400, statusMessage: 'The version name may contain letters, digits and . _ + - only (e.g. 1.0.0).' })
  const versionCode = optionalInt(field('versionCode') === '' ? undefined : field('versionCode'), 'Version code', 0, 2_000_000_000) ?? 0
  const notes = text(field('notes'), 'Notes', { max: 600 })
  const publish = ['1', 'true', 'on'].includes((field('publish') ?? '').toLowerCase())

  if (file.data.length > MAX_APK_BYTES) throw createError({ statusCode: 413, statusMessage: `This file is too large (${Math.round(MAX_APK_BYTES / 1024 / 1024)} MB at most).` })
  const problem = inspectApk(file.data)
  if (problem) throw createError({ statusCode: 400, statusMessage: problem })

  const digest = sha256(file.data)
  const twin = await prisma.appRelease.findFirst({ where: { platform: PLATFORM, OR: [{ sha256: digest }, { versionName }] }, select: { versionName: true, sha256: true } })
  if (twin) throw createError({ statusCode: 409, statusMessage: twin.sha256 === digest ? `This exact file is already uploaded (version ${twin.versionName}).` : `Version ${versionName} already exists. Use a new version name.` })

  await mkdir(appReleasesDir(), { recursive: true })
  const stored = `${randomBytes(16).toString('hex')}.apk`
  await writeFile(releasePath(stored), file.data, { flag: 'wx', mode: 0o640 })
  let release
  try {
    release = await prisma.appRelease.create({
      data: { platform: PLATFORM, versionName, versionCode, file: stored, fileName: downloadName(versionName), bytes: file.data.length, sha256: digest, notes, uploadedBy: admin.name },
    })
    if (publish) {
      await prisma.$transaction([
        prisma.appRelease.updateMany({ where: { platform: PLATFORM, published: true }, data: { published: false } }),
        prisma.appRelease.update({ where: { id: release.id }, data: { published: true, publishedAt: new Date() } }),
      ])
    }
  } catch (error) {
    await rm(releasePath(stored), { force: true })
    throw error
  }
  await audit(event, { action: 'app.release.upload', targetType: 'app-release', targetId: release.id, targetName: versionName, details: { bytes: release.bytes, sha256: digest, published: publish } })
  return { id: release.id, published: publish }
})
