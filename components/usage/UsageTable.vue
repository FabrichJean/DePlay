<script setup lang="ts">
import type { UsageProject } from '~/types/usage'

// Consommation projet par projet : stockage, trafic des 14 derniers jours, déploiements. Tri en cliquant sur une colonne.
const props = defineProps<{ projects: UsageProject[] }>()

type Key = 'name' | 'storageBytes' | 'visits' | 'requests' | 'bytes' | 'errors' | 'deployments'
const COLUMNS: { key: Key, label: string, hide?: boolean }[] = [
  { key: 'storageBytes', label: 'Storage' },
  { key: 'visits', label: 'Visits' },
  { key: 'requests', label: 'Requests', hide: true },
  { key: 'bytes', label: 'Data sent', hide: true },
  { key: 'errors', label: '5xx', hide: true },
  { key: 'deployments', label: 'Deploys', hide: true },
]
const TYPE: Record<UsageProject['type'], string> = { website: 'site', webservice: 'service', shell: 'shell', bucket: 'bucket' }

const sort = ref<{ key: Key, desc: boolean }>({ key: 'storageBytes', desc: true })
const query = ref('')

function sortBy(key: Key) {
  sort.value = sort.value.key === key ? { key, desc: !sort.value.desc } : { key, desc: key !== 'name' }
}

const rows = computed(() => {
  const text = query.value.trim().toLowerCase()
  const { key, desc } = sort.value
  return props.projects
    .filter((project) => !text || project.name.toLowerCase().includes(text))
    .sort((a, b) => {
      const order = key === 'name' ? a.name.localeCompare(b.name) : (a[key] as number) - (b[key] as number)
      return (desc ? -order : order) || a.name.localeCompare(b.name)
    })
})

const served = (project: UsageProject) => project.type === 'website' || project.type === 'webservice'
const max = computed(() => ({
  storage: Math.max(1, ...props.projects.map((project) => project.storageBytes)),
  visits: Math.max(1, ...props.projects.map((project) => project.visits)),
}))
const num = (value: number) => value.toLocaleString()
const arrow = (key: Key) => (sort.value.key === key ? (sort.value.desc ? '↓' : '↑') : '')
</script>

<template>
  <section class="card ov-panel">
    <header class="head">
      <p class="label">{{ $t('By project · 14 days') }}</p>
      <input v-if="projects.length > 6" v-model="query" class="search" type="search" :placeholder="$t('Filter by name')" :aria-label="$t('Filter projects')">
    </header>

    <div v-if="rows.length" class="table" role="table">
      <div class="tr th" role="row">
        <button type="button" class="col-name" :aria-sort="sort.key === 'name' ? (sort.desc ? 'descending' : 'ascending') : 'none'" @click="sortBy('name')">{{ $t('Project {0}', [arrow('name')]) }}</button>
        <button v-for="column in COLUMNS" :key="column.key" type="button" class="num" :class="{ hide: column.hide }" :aria-sort="sort.key === column.key ? (sort.desc ? 'descending' : 'ascending') : 'none'" @click="sortBy(column.key)">{{ column.label }} {{ arrow(column.key) }}</button>
      </div>
      <div v-for="project in rows" :key="project.id" class="tr" role="row">
        <NuxtLink class="col-name" :to="project.type === 'shell' ? `/shell/${project.id}` : project.type === 'bucket' ? `/buckets/${project.id}` : `/projects/${project.id}`">
          <strong>{{ project.name }}</strong>
          <span class="kind mono">{{ TYPE[project.type] }}</span>
        </NuxtLink>
        <span class="num mono cell">
          {{ project.storageBytes ? formatSize(project.storageBytes) : '—' }}
          <i class="mini"><b :style="{ width: `${(project.storageBytes / max.storage) * 100}%` }" /></i>
        </span>
        <span class="num mono cell">
          <template v-if="served(project)">{{ num(project.visits) }}<i class="mini"><b class="blue" :style="{ width: `${(project.visits / max.visits) * 100}%` }" /></i></template>
          <template v-else>—</template>
        </span>
        <span class="num mono hide">{{ served(project) ? num(project.requests) : '—' }}</span>
        <span class="num mono hide">{{ served(project) ? formatSize(project.bytes) : '—' }}</span>
        <span class="num mono hide" :class="{ bad: project.errors > 0 }">{{ served(project) ? num(project.errors) : '—' }}</span>
        <span class="num mono hide">{{ project.deployments || '—' }}</span>
      </div>
    </div>
    <p v-else class="empty">{{ $t(projects.length ? 'No project matches.' : 'No project yet.') }}</p>
    <p class="hint">{{ $t('Traffic comes from the nginx logs of published sites and services. Shells and buckets have no public traffic.') }}</p>
  </section>
</template>

<style scoped>
.ov-panel { display: flex; flex-direction: column; gap: 12px; padding: 18px 0 14px; min-width: 0; overflow: hidden; }
.head { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 0 20px; }
.search { width: 220px; max-width: 55%; height: 30px; padding: 0 10px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--bg); color: var(--text); font: inherit; font-size: 12.5px; }
.search:focus { outline: none; border-color: var(--primary-border); }
.table { border-top: 1px solid var(--border); overflow-x: auto; }
.tr { display: grid; grid-template-columns: minmax(150px, 1.6fr) repeat(6, minmax(78px, 1fr)); align-items: center; gap: 12px; padding: 10px 20px; min-width: 0; }
.tr + .tr { border-top: 1px solid var(--border); }
.tr:not(.th):hover { background: var(--card-hover); }
.th { padding-top: 8px; padding-bottom: 8px; }
.th button { border: 0; background: none; padding: 0; color: var(--subtle); font-family: var(--font-mono); font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase; cursor: pointer; text-align: left; }
.th button:hover { color: var(--text); }
.th .num { text-align: right; }
.col-name { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.col-name strong { font-size: 13.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
a.col-name:hover strong { color: var(--primary); }
.kind { font-size: 11px; color: var(--subtle); }
.num { text-align: right; font-size: 12.5px; }
.num.bad { color: var(--danger); }
.cell { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
.mono { font-family: var(--font-mono); }
.mini { display: block; width: 100%; height: 3px; border-radius: 2px; background: var(--border); overflow: hidden; }
.mini b { display: block; height: 100%; border-radius: 2px; background: var(--subtle); }
.mini b.blue { background: var(--primary); }
.empty { padding: 20px; font-size: 13px; color: var(--muted); }
.hint { padding: 0 20px; font-size: 11.5px; color: var(--subtle); }
@media (max-width: 900px) {
  .tr { grid-template-columns: minmax(0, 1.4fr) repeat(2, minmax(70px, 1fr)); }
  .hide { display: none; }
}
</style>
