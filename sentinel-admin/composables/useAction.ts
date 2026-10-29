// Appelle une route qui modifie quelque chose (PATCH/POST/DELETE), protège contre les doubles clics, renvoie l'erreur lisible
export function useAction() {
  const busy = ref(false)
  const error = ref('')
  async function run(url: string, opts: { method?: 'POST' | 'PATCH' | 'DELETE', body?: unknown } = {}) {
    if (busy.value) return false
    busy.value = true
    error.value = ''
    try {
      await $fetch(url, { method: opts.method ?? 'POST', body: opts.body })
      return true
    } catch (err: any) {
      error.value = err?.data?.statusMessage || err?.statusMessage || 'The request failed.'
      return false
    } finally {
      busy.value = false
    }
  }
  return { run, busy, error }
}
