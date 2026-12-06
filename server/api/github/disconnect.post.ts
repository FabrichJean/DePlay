// Retire la connexion GitHub de ce compte Deplay (les autres comptes reliés au même GitHub ne sont pas touchés)
export default defineEventHandler(async (event) => {
  const { userId } = requireSessionUser(event)
  const removed = await forgetGithubConnection(userId)
  if (removed) activity(event, { action: 'github.disconnect', targetType: 'github' })
  return { ok: true }
})
