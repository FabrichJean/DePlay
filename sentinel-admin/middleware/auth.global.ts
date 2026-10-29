// Garde d'accès global : sans session, toute page sauf /login redirige vers la connexion.
export default defineNuxtRouteMiddleware(async (to) => {
  if (to.path === '/login') return
  const me = await $fetch('/api/me').catch(() => ({ signedIn: false }))
  if (!me.signedIn) return navigateTo('/login')
})
