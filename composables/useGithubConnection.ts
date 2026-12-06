// Connexion GitHub propre à Deplay. « enabled » : l'OAuth App est configurée ; sinon on garde la liaison GitHub de Clerk.
export function useGithubConnection() {
  const { data, refresh } = useFetch<{ enabled: boolean, connected: boolean, login: string }>('/api/github/connection', {
    key: 'github-connection',
    lazy: true,
    server: false,
    default: () => ({ enabled: false, connected: false, login: '' }),
  })
  const connectUrl = (back: 'import' | 'settings') => `/api/github/connect?return=${back}`
  return { connection: data, refresh, connectUrl }
}
