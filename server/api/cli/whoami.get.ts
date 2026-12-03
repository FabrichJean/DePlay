import { siteDomain } from '../../../utils/platform-urls.mjs'

// Vérification du jeton par la CLI (deplay login / whoami)
export default defineEventHandler(async (event) => {
  const userId = currentUserId(event)
  const lim = await limitsFor(userId)
  const [projects, used] = await Promise.all([
    prisma.project.count({ where: { ownerId: userId } }),
    storageUsed(userId),
  ])

  // admin : ce jeton ouvre l'administration (jeton d'administration d'un compte administrateur) ;
  // adminEligible : le compte est administrateur mais ce jeton n'a pas ce droit (l'application propose d'en créer un)
  const accountIsAdmin = await isAdmin(event, userId)
  const token = event.context.apiToken

  return {
    userId,
    admin: Boolean(token?.allowAdmin && accountIsAdmin),
    adminEligible: accountIsAdmin && !token?.allowAdmin,
    expiresAt: token ? (await prisma.apiToken.findUnique({ where: { id: token.id }, select: { expiresAt: true } }))?.expiresAt?.toISOString() ?? null : null,
    token: event.context.apiToken?.name ?? null,
    shell: event.context.apiToken?.allowShell ?? false,
    projects,
    storage: { used, quota: lim.storageQuotaBytes },
    // Domaine des sites publiés par ce serveur (la CLI l'affiche avant de créer un projet)
    siteDomain: siteDomain(),
  }
})
