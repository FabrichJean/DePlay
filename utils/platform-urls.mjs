// Domaines et adresses de l'instance, lus dans l'environnement. Partagé par l'app (serveur), le worker et le serveur de shell.
// Une instance auto-hébergée règle ces variables dans .env ; aucune adresse de l'instance officielle n'est écrite en dur ailleurs.
//   SITE_DOMAIN          domaine des sites publiés : https://<projet>.<SITE_DOMAIN>
//   DEPLAY_APP_URL       adresse de la console (connexion, tableau de bord, API)
//   DEPLAY_LANDING_URL   site public (présentation, /docs) ; vide = la console sert elle-même ces pages
//   SHELL_PREVIEW_DOMAIN domaine des liens publics d'aperçu des shells ; vide = SITE_DOMAIN

const read = (env, key) => String(env?.[key] ?? '').trim()
const trimSlash = (value) => value.replace(/\/+$/, '')

export const DEFAULT_SITE_DOMAIN = 'localhost'
export const DEFAULT_APP_URL = 'http://localhost:3000'

export function siteDomain(env = process.env) {
  return (read(env, 'SITE_DOMAIN') || DEFAULT_SITE_DOMAIN).toLowerCase().replace(/^\.+|\.+$/g, '')
}

export function appUrl(env = process.env) {
  return trimSlash(read(env, 'DEPLAY_APP_URL') || DEFAULT_APP_URL)
}

export function landingUrl(env = process.env) {
  return trimSlash(read(env, 'DEPLAY_LANDING_URL'))
}

export function previewDomain(env = process.env) {
  return (read(env, 'SHELL_PREVIEW_DOMAIN') || siteDomain(env)).toLowerCase()
}

export function hostOf(url) {
  try { return new URL(url).hostname } catch { return '' }
}

// Adresse publique d'un projet
export function projectUrl(name, env = process.env) {
  return `https://${name}.${siteDomain(env)}`
}

// Lien vers la documentation : site public s'il existe, sinon la page /docs servie par la console
export function docsUrl(env = process.env) {
  return `${landingUrl(env) || appUrl(env)}/docs`
}

// Expéditeur des e-mails par défaut : noreply@<domaine de la console>
export function mailFrom(env = process.env) {
  return read(env, 'DEPLAY_MAIL_FROM') || `Deplay <noreply@${hostOf(appUrl(env)) || 'localhost'}>`
}
