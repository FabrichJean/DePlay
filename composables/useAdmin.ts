// Outils communs aux pages d'administration : messages éphémères, appels à l'API, formats d'affichage
export interface Toast {
  id: number
  tone: 'ok' | 'error'
  text: string
}

export function useToasts() {
  const toasts = useState<Toast[]>('admin-toasts', () => [])
  let next = useState<number>('admin-toast-id', () => 1)
  function push(tone: Toast['tone'], text: string) {
    const id = next.value++
    toasts.value = [...toasts.value, { id, tone, text }]
    setTimeout(() => { toasts.value = toasts.value.filter((toast) => toast.id !== id) }, tone === 'error' ? 8000 : 4000)
  }
  return { toasts, ok: (text: string) => push('ok', text), fail: (text: string) => push('error', text) }
}

export function errorText(error: unknown, fallback = 'The request failed.'): string {
  const known = error as { data?: { statusMessage?: string, message?: string }, statusMessage?: string, message?: string }
  return known?.data?.statusMessage ?? known?.statusMessage ?? known?.data?.message ?? known?.message ?? fallback
}

// Appel d'écriture : le résultat est signalé par un message ; renvoie la réponse, ou null si l'appel a échoué
export function useAdminAction() {
  const { ok, fail } = useToasts()
  const busy = ref(false)
  async function run<T = unknown>(url: string, options: { method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: unknown, success?: string | ((result: T) => string) } = {}): Promise<T | null> {
    busy.value = true
    try {
      const result = await $fetch<T>(url, { method: options.method ?? 'POST', body: options.body ?? {} })
      const message = typeof options.success === 'function' ? options.success(result) : options.success
      if (message) ok(message)
      return result
    } catch (error) {
      fail(errorText(error))
      return null
    } finally {
      busy.value = false
    }
  }
  return { run, busy }
}
