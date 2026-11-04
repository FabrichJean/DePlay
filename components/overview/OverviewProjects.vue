<script setup lang="ts">
import type { Project } from '~/types/project'
import type { OverviewHealthItem } from '~/types/overview'

// Tous les projets du compte, filtrables par type et par nom ; l'état tient compte de la disponibilité mesurée
const props = defineProps<{ projects: Project[], health: OverviewHealthItem[] }>()

type Filter = 'all' | Project['type']
const filter = ref<Filter>('all')
const query = ref('')
const expanded = ref(false)
const LIMIT = 8

const TYPE_LABEL: Record<Project['type'], string> = { website: 'Websites', webservice: 'Services', shell: 'Shells', bucket: 'Buckets' }
const TYPE_SHORT: Record<Project['type'], string> = { website: 'site', webservice: 'service', shell: 'shell', bucket: 'bucket' }

const tabs = computed(() => {
  const counts = new Map<Project['type'], number>()
  for (const project of props.projects) counts.set(project.type, (counts.get(project.type) ?? 0) + 1)
  return [
    { key: 'all' as Filter, label: 'All', count: props.projects.length },
    ...(['website', 'webservice', 'shell', 'bucket'] as const).filter((type) => counts.get(type)).map((type) => ({ key: type as Filter, label: TYPE_LABEL[type], count: counts.get(type) ?? 0 })),
  ]
})

// Un filtre dont le type a disparu (projet supprimé) retombe sur « All »
watch(tabs, (list) => { if (!list.some((tab) => tab.key === filter.value)) filter.value = 'all' })

const healthOf = computed(() => new Map(props.health.map((item) => [item.projectId, item])))

function stateOf(project: Project): { key: string, label: string } {
  if (project.status === 'suspended') return { key: 'failed', label: 'Suspended' }
  if (project.status === 'building') return { key: 'building', label: 'Building' }
  if (project.status === 'attention') return { key: 'attention', label: 'Needs attention' }
  const health = healthOf.value.get(project.id)
  if (health?.state === 'down') return { key: 'failed', label: 'Down' }
  return { key: 'live', label: project.type === 'shell' || project.type === 'bucket' ? 'Ready' : 'Live' }
}

function linkOf(project: Project) {
  return project.type === 'shell' ? `/shell/${project.id}` : project.type === 'bucket' ? `/buckets/${project.id}` : `/projects/${project.id}`
}

const filtered = computed(() => {
  const text = query.value.trim().toLowerCase()
  return props.projects.filter((project) => (filter.value === 'all' || project.type === filter.value) && (!text || project.name.toLowerCase().includes(text) || project.url.toLowerCase().includes(text)))
})
const visible = computed(() => (expanded.value || query.value ? filtered.value : filtered.value.slice(0, LIMIT)))

function size(bytes: number) {
  if (bytes < 1024 ** 2) return `${Math.max(0, Math.round(bytes / 1024))} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`
}
function detail(project: Project) {
  if (project.type === 'bucket') return `${project.fileCount.toLocaleString()} files · ${size(project.sizeBytes)}`
  if (project.type === 'shell') return 'terminal'
  return project.url ? project.url.replace(/^https?:\/\//, '') : 'not published'
}
</script>

<template>
  <section class="card ov-panel">
    <header class="head">
      <p class="label">{{ $t('Projects') }}</p>
      <input v-if="projects.length > LIMIT" v-model="query" class="search" type="search" :placeholder="$t('Filter by name or address')" :aria-label="$t('Filter projects')">
    </header>

    <div v-if="tabs.length > 2" class="tabs" role="tablist" :aria-label="$t('Project type')">
      <button v-for="tab in tabs" :key="tab.key" type="button" role="tab" :aria-selected="filter === tab.key" :class="{ on: filter === tab.key }" @click="filter = tab.key">
        {{ $t(tab.label) }} <span>{{ tab.count }}</span>
      </button>
    </div>

    <div v-if="visible.length" class="table">
      <NuxtLink v-for="project in visible" :key="project.id" :to="linkOf(project)" class="row">
        <span class="sdot" :class="`is-${stateOf(project).key}`" :title="stateOf(project).label" />
        <span class="who">
          <strong>{{ project.name }}</strong>
          <span class="sub mono">{{ detail(project) }}</span>
        </span>
        <span class="kind mono">{{ TYPE_SHORT[project.type] }}</span>
        <span class="spark" aria-hidden="true">
          <ProjectSparkline v-if="project.sparkline.some((value) => value > 0)" :points="project.sparkline" color="#3b82f6" />
        </span>
        <span class="when mono">{{ project.updatedLabel }}</span>
      </NuxtLink>
    </div>
    <p v-else class="empty">{{ $t(projects.length ? 'No project matches.' : 'No project yet.') }}</p>

    <footer v-if="filtered.length > LIMIT && !query" class="foot">
      <button type="button" class="more" @click="expanded = !expanded">{{ expanded ? 'Show fewer' : `Show all ${filtered.length}` }}</button>
    </footer>
  </section>
</template>

<style scoped>
.ov-panel { display: flex; flex-direction: column; gap: 12px; padding: 18px 0 0; min-width: 0; overflow: hidden; }
.head { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 0 20px; }
.search { width: 220px; max-width: 55%; height: 30px; padding: 0 10px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--bg); color: var(--text); font: inherit; font-size: 12.5px; }
.search:focus { outline: none; border-color: var(--primary-border); }
.tabs { display: flex; gap: 4px; padding: 0 20px; flex-wrap: wrap; }
.tabs button { height: 28px; padding: 0 10px; border: 1px solid transparent; border-radius: 999px; background: transparent; color: var(--muted); font: inherit; font-size: 12.5px; cursor: pointer; }
.tabs button span { margin-left: 4px; font-family: var(--font-mono); font-size: 11px; color: var(--subtle); }
.tabs button:hover { color: var(--text); }
.tabs button.on { border-color: var(--border-strong); background: var(--card-hover); color: var(--text); }
.table { border-top: 1px solid var(--border); }
.row { display: grid; grid-template-columns: 8px minmax(0, 1.6fr) 56px 90px 70px; align-items: center; gap: 14px; padding: 11px 20px; transition: background 0.12s; }
.row + .row { border-top: 1px solid var(--border); }
.row:hover { background: var(--card-hover); }
.who { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.who strong { font-size: 13.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sub, .kind, .when { font-size: 11.5px; color: var(--subtle); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sub { color: var(--muted); }
.mono { font-family: var(--font-mono); }
.when { text-align: right; }
.spark { height: 26px; overflow: hidden; }
.spark :deep(.sparkline) { height: 26px; }
.sdot { width: 8px; height: 8px; border-radius: 50%; background: var(--subtle); }
.sdot.is-live { background: var(--ok); box-shadow: 0 0 8px rgba(34, 199, 138, 0.55); }
.sdot.is-building { background: var(--primary); box-shadow: 0 0 8px rgba(59, 130, 246, 0.7); animation: blink 1.4s ease-in-out infinite; }
.sdot.is-attention { background: var(--warn); box-shadow: 0 0 8px rgba(245, 158, 11, 0.45); }
.sdot.is-failed { background: var(--danger); box-shadow: 0 0 8px rgba(248, 113, 113, 0.45); }
@keyframes blink { 50% { opacity: 0.3; } }
.empty { padding: 24px 20px; font-size: 13px; color: var(--muted); }
.foot { border-top: 1px solid var(--border); }
.more { width: 100%; height: 40px; border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 12.5px; cursor: pointer; }
.more:hover { background: var(--card-hover); color: var(--text); }
@media (max-width: 900px) {
  .row { grid-template-columns: 8px minmax(0, 1fr) 70px; }
  .kind, .spark { display: none; }
  .search { width: 100%; max-width: none; }
}
</style>
