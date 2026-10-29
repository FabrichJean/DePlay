// Protège toute l'API : sans session valide, 401 partout sauf la connexion elle-même et la vérification de session.
const OPEN = new Set(['/api/login', '/api/me'])

export default defineEventHandler((event) => {
  const path = event.path.split('?')[0]
  if (!path.startsWith('/api/')) return
  if (OPEN.has(path)) return
  requireSession(event)
})
