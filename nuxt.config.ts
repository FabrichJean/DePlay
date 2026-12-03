import { landingUrl, siteDomain } from './utils/platform-urls.mjs'

export default defineNuxtConfig({
  modules: ['@clerk/nuxt'],
  // Le middleware Clerk est déclaré dans server/middleware/00.clerk.ts, avec authorizedParties (jetons émis pour la console seulement)
  clerk: { skipServerMiddleware: true },
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },

  // Nuxt 4 lit app/ par défaut ; on garde la structure à la racine du projet
  srcDir: '.',

  // storage/ contient les fichiers uploadés et les builds du worker (avec leurs node_modules) :
  // les surveiller épuise les descripteurs de fichiers et provoque des « spawn EBADF »
  ignore: ['storage/**', 'worker/**', 'prisma/*.db*'],
  watchers: {
    chokidar: { ignored: ['**/storage/**', '**/prisma/*.db*'] },
  },
  vite: {
    server: {
      watch: { ignored: ['**/storage/**', '**/prisma/*.db*'] },
    },
  },

  // Chaque fichier de components/ est exposé sous son nom seul (ex: AppIcon),
  // sans préfixe de dossier.
  components: [{ path: '~/components', pathPrefix: false }],

  css: ['~/assets/css/main.css', '~/assets/css/admin.css'],

  // Côté serveur uniquement. Surchargé par NUXT_PROJECTS_STORAGE_DIR (voir .env)
  runtimeConfig: {
    projectsStorageDir: './storage/projects',
    // Dossiers de travail du shell (un par projet) ; surchargé par NUXT_SHELL_WORKSPACES_DIR
    shellWorkspacesDir: '',
    // Adresse WebSocket du serveur de shell vue du navigateur ; vide = déduite de la requête. NUXT_SHELL_PUBLIC_URL
    shellPublicUrl: '',
    // Fichiers des buckets (un dossier par bucket) ; vide = à côté de storage/projects. NUXT_BUCKETS_DIR
    bucketsDir: '',
    // Visible du navigateur. Valeurs prises dans .env au build ; à l'exécution, NUXT_PUBLIC_SITE_DOMAIN et NUXT_PUBLIC_LANDING_URL les remplacent
    // (deploy/ecosystem.config.cjs les recopie depuis SITE_DOMAIN et DEPLAY_LANDING_URL).
    public: {
      siteDomain: siteDomain(),
      landingUrl: landingUrl(),
    },
  },

  app: {
    pageTransition: { name: 'page', mode: 'out-in' },
    head: {
      title: 'Deplay',
      htmlAttrs: { lang: 'en' },
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' }],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Caveat:wght@500&display=swap',
        },
      ],
    },
  },
})
