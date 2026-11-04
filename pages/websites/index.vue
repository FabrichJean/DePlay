<script setup lang="ts">
import type { ListStat } from '~/types/list'

const { isLoaded, isSignedIn } = useAuth()
const { projects: projectsFetch, overview } = useListExtras()
const { data } = await projectsFetch

useHead({
  title: () => (isSignedIn.value ? 'Websites · Deplay' : 'Deplay'),
})

// Seuls les sites statiques : les web services ont leur propre page
const projects = computed(() => (data.value?.projects ?? []).filter((project) => project.type === 'website'))
const health = computed(() => (overview.value?.health.items ?? []).filter((item) => item.type === 'website'))

const online = computed(() => projects.value.filter((project) => project.status === 'live' && !health.value.some((item) => item.projectId === project.id && item.state === 'down')).length)
const down = computed(() => health.value.filter((item) => item.state === 'down').length)
const visits = computed(() => projects.value.reduce((sum, project) => sum + project.sparkline.reduce((total, value) => total + value, 0), 0))
// Moyenne des disponibilités mesurées : un site sans vérification ne compte pas
const uptime = computed(() => {
  const measured = health.value.filter((item) => item.uptimePercent !== null)
  return measured.length ? Math.round((measured.reduce((sum, item) => sum + (item.uptimePercent as number), 0) / measured.length) * 100) / 100 : null
})

const stats = computed<ListStat[]>(() => {
  if (!projects.value.length) return []
  return [
    { label: 'Websites', value: String(projects.value.length), note: 'in your account' },
    { label: 'Online', value: `${online.value}/${projects.value.length}`, note: down.value ? `${down.value} down` : 'all answering', tone: down.value ? 'bad' : undefined },
    { label: 'Visits · 14 d', value: visits.value.toLocaleString(), note: 'pages viewed' },
    { label: 'Uptime · 24 h', value: uptime.value !== null ? `${uptime.value}%` : '—', note: uptime.value !== null ? `${health.value.filter((item) => item.uptimePercent !== null).length} measured` : 'no checks yet' },
  ]
})
</script>

<template>
  <div v-if="isSignedIn" class="page">
    <ListHead :title="$t('Websites')" subtitle="Static sites published from your repositories or uploaded files." new-to="/new/website" new-label="New website" :stats="stats" />
    <ProjectBrowser
      :projects="projects"
      noun="websites"
      :health="health"
      new-to="/new/website"
      new-label="New website"
      empty-icon="globe"
      empty-title="Publish your first website"
      empty-text="Import a Git repository or upload a folder. You get a public address with HTTPS, and a new version on every push if you turn on auto-deploy."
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
