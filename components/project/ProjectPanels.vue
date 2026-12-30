<script setup lang="ts">
import type { Project } from '~/types/project'
import type { IconName } from '~/constants/icons'

// Panneaux sous le détail d'un projet : historique et retour arrière, déploiement automatique, tâches planifiées, disponibilité
const props = defineProps<{ project: Project }>()
const emit = defineEmits<{ (event: 'changed'): void }>()

const route = useRoute()
const isService = computed(() => props.project.type === 'webservice')
const isGit = computed(() => props.project.source === 'git')
const isOwner = computed(() => props.project.role === 'owner')

const tabs = computed(() => {
  const list: { key: string, label: string, icon: IconName }[] = [{ key: 'history', label: 'Versions', icon: 'clock' }]
  // Auto-deploy et domaines : réservés au propriétaire
  if (isOwner.value) list.push({ key: 'git', label: 'Auto-deploy', icon: 'gitBranch' })
  if (isService.value) list.push({ key: 'cron', label: 'Scheduled tasks', icon: 'calendar' })
  if (isService.value && isOwner.value) list.push({ key: 'database', label: 'Database', icon: 'database' })
  if (isOwner.value) list.push({ key: 'domains', label: 'Domains', icon: 'globe' })
  list.push({ key: 'uptime', label: 'Uptime', icon: 'activity' })
  list.push({ key: 'team', label: 'Team', icon: 'users' })
  return list
})

const requested = typeof route.query.panel === 'string' ? route.query.panel : ''
const current = ref(tabs.value.some((tab) => tab.key === requested) ? requested : 'history')
</script>

<template>
  <section class="pp" :aria-label="$t('Project tools')">
    <div class="pp-tabs" role="tablist">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        type="button"
        role="tab"
        class="pp-tab"
        :class="{ 'is-active': current === tab.key }"
        :aria-selected="current === tab.key"
        @click="current = tab.key"
      >
        <AppIcon :name="tab.icon" :size="15" />
        {{ $t(tab.label) }}
      </button>
    </div>

    <ProjectHistory v-if="current === 'history'" :project="project" @changed="emit('changed')" />
    <ProjectGit v-else-if="current === 'git'" :project="project" :is-git="isGit" />
    <ProjectCron v-else-if="current === 'cron'" :project="project" />
    <ProjectDatabase v-else-if="current === 'database'" :project="project" />
    <ProjectDomains v-else-if="current === 'domains'" :project="project" />
    <ProjectTeam v-else-if="current === 'team'" :project="project" />
    <ProjectUptime v-else :project="project" />
  </section>
</template>
