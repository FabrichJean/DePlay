// Préférences d'affichage : thème (clair / sombre / auto) et langue (en / fr), mémorisées dans des cookies
// pour que le serveur rende déjà la bonne langue ; le thème est appliqué avant l'affichage (voir app.vue).
export type ThemePref = 'system' | 'light' | 'dark'
export type Lang = 'en' | 'fr'

const YEAR = 60 * 60 * 24 * 365

export function usePrefs() {
  const theme = useCookie<ThemePref>('deplay-theme', { default: () => 'system', maxAge: YEAR, sameSite: 'lax' })
  const langCookie = useCookie<Lang | null>('deplay-lang', { default: () => null, maxAge: YEAR, sameSite: 'lax' })
  // Sans choix mémorisé : langue du navigateur (lue côté serveur dans la requête, puis transmise au client)
  const detected = useState<Lang>('deplay-lang-detected', () => {
    const header = import.meta.server ? (useRequestHeader('accept-language') ?? '') : (navigator.language ?? '')
    return header.toLowerCase().startsWith('fr') ? 'fr' : 'en'
  })
  const lang = computed<Lang>({
    get: () => (langCookie.value === 'fr' || langCookie.value === 'en' ? langCookie.value : detected.value),
    set: (value) => { langCookie.value = value },
  })

  // Thème réellement affiché (« système » résolu), utile aux composants tiers comme le formulaire Clerk
  const resolved = useState<'light' | 'dark'>('deplay-theme-resolved', () => (theme.value === 'light' ? 'light' : 'dark'))

  function applyTheme() {
    if (!import.meta.client) return
    const dark = !window.matchMedia('(prefers-color-scheme: light)').matches
    resolved.value = theme.value === 'system' ? (dark ? 'dark' : 'light') : theme.value
    document.documentElement.setAttribute('data-theme', resolved.value)
  }

  function setTheme(value: ThemePref) { theme.value = value; applyTheme() }
  function cycleTheme() { setTheme(theme.value === 'system' ? 'light' : theme.value === 'light' ? 'dark' : 'system') }
  function toggleLang() { lang.value = lang.value === 'fr' ? 'en' : 'fr' }

  return { theme, resolved, lang, setTheme, cycleTheme, toggleLang, applyTheme }
}
