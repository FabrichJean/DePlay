// $t('English text', [valeurs]) disponible dans tous les templates et via useNuxtApp().$t
export default defineNuxtPlugin(() => {
  const { lang } = usePrefs()
  return { provide: { t: (key: unknown, args?: unknown[]) => translate(lang.value, key, args) } }
})
