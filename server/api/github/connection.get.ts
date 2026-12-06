// État de la connexion GitHub propre à Deplay (enabled : l'OAuth App est configurée sur ce serveur)
export default defineEventHandler(async (event) => {
  const { userId } = requireUser(event)
  const row = await prisma.githubConnection.findUnique({ where: { userId }, select: { login: true } })
  return { enabled: githubOAuth() !== null, connected: row !== null, login: row?.login ?? '' }
})
