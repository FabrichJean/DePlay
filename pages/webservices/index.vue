<script setup lang="ts">
import type { ListStat } from '~/types/list'
import limitsConfig from '~/config/limits.json'
import { isUnlimited, formatLimit } from '~/utils/limits-format.mjs'

const { data: platform } = usePlatform()
const maxServices = computed(() => platform.value?.limits.maxWebServices ?? limitsConfig.maxWebServicesPerUser)

const { isLoaded, isSignedIn } = useAuth()
const { projects: projectsFetch, overview, services: servicesData } = useListExtras({ services: true })
const { data } = await projectsFetch
const services = computed(() => servicesData?.value ?? null)

useHead({
  title: () => (isSignedIn.value ? 'Web services · Deplay' : 'Deplay'),
})

// Seuls les web services : les sites statiques ont leur propre page
const projects = computed(() => (data.value?.projects ?? []).filter((project) => project.type === 'webservice'))
const health = computed(() => (overview.value?.health.items ?? []).filter((item) => item.type === 'webservice'))
const containers = computed(() => services.value?.services ?? [])

const available = computed(() => services.value?.available ?? true)
const running = computed(() => projects.value.filter((project) => containers.value.find((item) => item.id === project.id)?.state === 'running').length)
const visits = computed(() => projects.value.reduce((sum, project) => sum + project.sparkline.reduce((total, value) => total + value, 0), 0))
const uptime = computed(() => {
  const measured = health.value.filter((item) => item.uptimePercent !== null)
  return measured.length ? Math.round((measured.reduce((sum, item) => sum + (item.uptimePercent as number), 0) / measured.length) * 100) / 100 : null
})
const limitText = computed(() => {
  if (!services.value) return ''
  const { memory, cpus } = services.value.limits
  if (memory === 'unlimited' || cpus === 'unlimited') return 'no cap on memory or CPU'
  return `each up to ${memory.toUpperCase().replace(/G$/, ' GB').replace(/M$/, ' MB')} of memory and ${cpus} CPU`
})

const stats = computed<ListStat[]>(() => {
  if (!projects.value.length) return []
  const used = projects.value.filter((project) => project.role === 'owner').length
  return [
    { label: 'Web services', value: `${used}/${formatLimit(maxServices.value)}`, percent: isUnlimited(maxServices.value) ? null : maxServices.value ? Math.round((used / maxServices.value) * 100) : null, note: 'used' },
    { label: 'Running', value: services.value ? (available.value ? `${running.value}/${used}` : '—') : '…', note: available.value ? (running.value < used ? `${used - running.value} not running` : 'all running') : 'state unavailable', tone: available.value && running.value < used ? 'warn' : undefined },
    { label: 'Visits · 14 d', value: visits.value.toLocaleString(), note: 'pages viewed' },
    { label: 'Uptime · 24 h', value: uptime.value !== null ? `${uptime.value}%` : '—', note: uptime.value !== null ? 'checked every minute' : 'no checks yet' },
  ]
})
</script>

<template>
  <div v-if="isSignedIn" class="page">
    <ListHead
      :title="$t('Web services')"
      :subtitle="`Long-running processes on a port, each with its own public address${limitText ? ` · ${limitText}` : ''}.`"
      new-to="/new/website?type=webservice"
      new-label="New web service"
      :stats="stats"
    />
    <ProjectBrowser
      :projects="projects"
      noun="web services"
      :health="health"
      :services="containers"
      new-to="/new/website?type=webservice"
      new-label="New web service"
      empty-icon="server"
      empty-title="Run your first web service"
      empty-text="Deploy an API or a background process from Git. Deplay builds it, starts it in its own container and gives it a public HTTPS address. You can add scheduled tasks and custom domains afterwards."
    />
  </div>

  <LandingHero v-else-if="isLoaded" />
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
</style>
