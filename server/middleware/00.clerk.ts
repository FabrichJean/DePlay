import { clerkMiddleware } from '@clerk/nuxt/server'
import { appUrl } from '../../utils/platform-urls.mjs'

// Session Clerk, avec une seule origine autorisée : la console.
// Les sites publiés partagent le domaine de la plateforme (<projet>.<SITE_DOMAIN>). Leur JavaScript peut demander à l'API Clerk
// (clerk.<domaine>) un jeton de session du visiteur connecté, puis l'envoyer à l'API avec Authorization: Bearer, sans cookie ni Origin
// (la protection CSRF ne le voit pas). Ce jeton porte l'origine qui l'a demandé (claim azp) : on refuse tout jeton qui n'a pas été émis
// pour la console (DEPLAY_APP_URL). Sans DEPLAY_APP_URL (développement local), aucune restriction : l'adresse par défaut ne
// correspondrait peut-être pas à celle du navigateur, et toutes les sessions seraient refusées.
const configured = Boolean(process.env.DEPLAY_APP_URL?.trim())
if (!configured && !import.meta.dev) {
  console.warn('[deplay] DEPLAY_APP_URL is not set: Clerk session tokens from any origin of the domain are accepted.')
}

export default clerkMiddleware({ authorizedParties: configured ? [appUrl()] : undefined })
