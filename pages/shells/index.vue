<script setup lang="ts">
import type { ListStat } from '~/types/list'
import limitsConfig from '~/config/limits.json'
import { isUnlimited, formatLimit } from '~/utils/limits-format.mjs'

const { data: platform } = usePlatform()
const maxShells = computed(() => platform.value?.limits.maxShellProjects ?? limitsConfig.maxShellProjectsPerUser)

const { isLoaded, isSignedIn } = useAuth()
const { projects: projectsFetch } = useListExtras()
const { data } = await projectsFetch

useHead({
  title: () => (isSignedIn.value ? 'Shells · Deplay' : 'Deplay'),
})

// Seuls les projets de type shell : sites et web services ont leurs pages
const projects = computed(() => (data.value?.projects ?? []).filter((project) => project.type === 'shell'))
const latest = computed(() => [...projects.value].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0])

const stats = computed<ListStat[]>(() => {
  if (!projects.value.length) return []
  const used = projects.value.filter((project) => project.role === 'owner').length
  return [
    { label: 'Shells', value: `${used}/${formatLimit(maxShells.value)}`, percent: isUnlimited(maxShells.value) ? null : maxShells.value ? Math.round((used / maxShells.value) * 100) : null, note: isUnlimited(maxShells.value) ? 'unlimited' : used >= maxShells.value ? 'limit reached' : `${maxShells.value - used} left` },
    { label: 'Last activity', value: latest.value?.updatedLabel ?? '—', note: latest.value?.name ?? '' },
  ]
})
</script>

<template>
  <div v-if="isSignedIn" class="page">
    <ListHead
      :title="$t('Shells')"
      subtitle="A terminal on a permanent workspace, with no deployment of its own. Deploy a folder of it as a web service from the shell."
      new-to="/new/shell"
      new-label="New shell"
      :stats="stats"
    />
    <ProjectBrowser
      :projects="projects"
      noun="shells"
      :status-filters="false"
      :cards="false"
      new-to="/new/shell"
      new-label="New shell"
      empty-icon="terminal"
      empty-title="Open your first shell"
      empty-text="A shell gives you a terminal on a workspace that stays between sessions: clone, build and test your code there, then deploy a folder as a web service."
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
