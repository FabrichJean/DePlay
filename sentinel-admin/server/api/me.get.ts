export default defineEventHandler(async (event) => {
  const session = currentSession(event)
  return { signedIn: Boolean(session), name: session?.name ?? null }
})
