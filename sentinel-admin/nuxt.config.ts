export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  srcDir: '.',
  ignore: ['data/*.db*', 'deploy/**'],
  watchers: { chokidar: { ignored: ['**/data/*.db*'] } },
  vite: { server: { watch: { ignored: ['**/data/*.db*'] } } },

  components: [{ path: '~/components', pathPrefix: false }],
  css: ['~/assets/css/main.css'],

  app: {
    head: {
      title: 'Sentinel',
      htmlAttrs: { lang: 'en' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'robots', content: 'noindex, nofollow' },
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },

  nitro: {
    // Port par défaut en production : surchargé par PORT (voir deploy/systemd/sentinel-admin.service)
    devProxy: {},
  },
})
