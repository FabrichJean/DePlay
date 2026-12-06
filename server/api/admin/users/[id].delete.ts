import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { clerkClient } from '@clerk/nuxt/server'

// Supprime les données d'un compte (projets, fichiers, jetons, état) et, si demandé, le compte chez Clerk.
// Confirmation : l'adresse e-mail du compte (ou son identifiant s'il n'en a plus).
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = idParam(event)
  const body = await adminBody(event)

  if (id === admin.userId) throw createError({ statusCode: 409, statusMessage: 'You cannot delete your own account.' })
  await assertNotAdminTarget(event, id, 'Deletion')

  const user = await getUserSummary(event, id, true).catch(() => null)
  const label = user?.email || id
  requireConfirmation(body, label)

  const projects = await prisma.project.findMany({ where: { ownerId: id } })
  // Les sessions de shell du compte sont fermées avant de toucher aux dossiers
  await sendCommand('shell', 'kill-owner', { ownerId: id }, admin.userId)
  let removed = 0
  for (const project of projects) {
    await deleteProjectCompletely(project)
    removed++
  }
  const tokens = await prisma.apiToken.deleteMany({ where: { userId: id } })
  await prisma.shellTicket.deleteMany({ where: { ownerId: id } })
  await forgetGithubConnection(id)
  await prisma.bucketShare.deleteMany({ where: { ownerId: id } })
  await forgetAccountTeams(id)
  await prisma.account.deleteMany({ where: { userId: id } })
  markSuspended(id, null)

  // Dossier personnel du shell et cache de build du compte
  const safe = id.replace(/[^A-Za-z0-9_-]/g, '_')
  await rm(join(workspacesRoot(), '.home', safe), { recursive: true, force: true }).catch(() => {})
  await rm(join(storageRoots().cache, safe), { recursive: true, force: true }).catch(() => {})

  let clerkDeleted = false
  if (body.deleteAccount === true && user) {
    await clerkClient(event).users.deleteUser(id)
    forgetUser(id)
    clerkDeleted = true
  }

  await audit(event, { action: 'user.delete', targetType: 'user', targetId: id, targetName: label, details: { projects: removed, tokens: tokens.count, clerkDeleted } })
  return { ok: true, projects: removed, tokens: tokens.count, clerkDeleted }
})
