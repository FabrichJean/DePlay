import type { OverviewResponse } from '~/types/overview'

interface ServicesResponse {
  available: boolean
  limits: { maxServices: number, memory: string, cpus: string }
  services: { id: string, state: string, memory: string | null }[]
}

// Données qui complètent la liste des projets : disponibilité mesurée, état des conteneurs. Actualisées toutes les 30 s
// avec la liste elle-même, pour qu'un build qui se termine ou un site qui tombe apparaisse sans recharger la page.
export function useListExtras(options: { services?: boolean } = {}) {
  const projects = useProjects()
  const overview = useFetch<OverviewResponse>('/api/overview', { key: 'overview', server: false, lazy: true })
  const services = options.services
    ? useFetch<ServicesResponse>('/api/services', { key: 'services', server: false, lazy: true })
    : null

  let timer: ReturnType<typeof setInterval> | undefined
  onMounted(() => {
    timer = setInterval(() => {
      if (document.hidden) return
      projects.refresh()
      overview.refresh()
      services?.refresh()
    }, 30_000)
  })
  onBeforeUnmount(() => clearInterval(timer))

  // `projects` reste l'objet complet (les pages l'attendent au rendu serveur) ; les autres sont des références sur leurs données
  return { projects, overview: overview.data, services: services?.data ?? null }
}
