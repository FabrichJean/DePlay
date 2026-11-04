<script setup lang="ts">
import type { IconName } from '~/constants/icons'
import type { Project } from '~/types/project'

// Liste d'un type de projet : recherche, filtre par état, tri, vue liste ou cartes, et message quand il n'y a rien.
// Sites et web services : états, tri par visites, cartes. Shells et buckets : recherche et tri seulement.
const props = withDefaults(defineProps<{
  projects: Project[]
  /** Pluriel affiché dans les messages (« websites ») */
  noun: string
  health?: { projectId: string, state: 'up' | 'down' | 'unknown', uptimePercent: number | null }[]
  services?: { id: string, state: string, memory: string | null }[]
  statusFilters?: boolean
  cards?: boolean
  newTo: string
  newLabel: string
  emptyIcon: IconName
  emptyTitle: string
  emptyText: string
}>(), { health: () => [], services: () => [], statusFilters: true, cards: true })

type Effective = 'live' | 'building' | 'attention' | 'suspended' | 'down' | 'stopped'
type SortKey = 'last-updated' | 'name' | 'visits'

const LABELS: Record<Effective, { label: string, color: string }> = {
  live: { label: 'Live', color: '#22c78a' },
  building: { label: 'Building', color: '#3b82f6' },
  attention: { label: 'Attention', color: '#f59e0b' },
  suspended: { label: 'Suspended', color: '#f87171' },
  down: { label: 'Down', color: '#f87171' },
  stopped: { label: 'Stopped', color: '#f59e0b' },
}
const ORDER: Effective[] = ['live', 'building', 'attention', 'down', 'stopped', 'suspended']

const query = ref('')
const filter = ref<'all' | Effective>('all')
const sort = ref<SortKey>('last-updated')
const view = ref<'grid' | 'list'>('list')

// La vue choisie est gardée dans ce navigateur ; sans stockage disponible, on reste en liste
const VIEW_KEY = 'deplay:list-view'
onMounted(() => {
  try {
    const saved = localStorage.getItem(VIEW_KEY)
    if (saved === 'grid' || saved === 'list') view.value = saved
  } catch {}
})
function setView(next: 'grid' | 'list') {
  view.value = next
  try { localStorage.setItem(VIEW_KEY, next) } catch {}
}

const healthOf = computed(() => new Map(props.health.map((item) => [item.projectId, item])))
const serviceOf = computed(() => new Map(props.services.map((item) => [item.id, item])))

function effective(project: Project): Effective {
  if (project.status === 'live') {
    if (healthOf.value.get(project.id)?.state === 'down') return 'down'
    const service = serviceOf.value.get(project.id)
    if (project.type === 'webservice' && service && service.state !== 'running' && service.state !== 'unknown') return 'stopped'
  }
  return project.status
}

const visitsOf = (project: Project) => project.sparkline.reduce((sum, value) => sum + value, 0)

const counts = computed(() => {
  const result = new Map<Effective, number>()
  for (const project of props.projects) result.set(effective(project), (result.get(effective(project)) ?? 0) + 1)
  return result
})
const chips = computed(() => [
  { key: 'all' as const, label: 'All', count: props.projects.length, color: '' },
  ...ORDER.filter((key) => counts.value.get(key)).map((key) => ({ key, label: LABELS[key].label, count: counts.value.get(key) ?? 0, color: LABELS[key].color })),
])
// Un filtre dont plus aucun projet ne relève (le site est repassé en ligne) retombe sur « All »
watch(chips, (list) => { if (!list.some((chip) => chip.key === filter.value)) filter.value = 'all' })

const visible = computed(() => {
  const text = query.value.trim().toLowerCase()
  const matching = props.projects.filter((project) => {
    if (filter.value !== 'all' && effective(project) !== filter.value) return false
    return !text || project.name.toLowerCase().includes(text) || project.url.toLowerCase().includes(text)
  })
  return [...matching].sort((a, b) => (sort.value === 'name' ? a.name.localeCompare(b.name) : sort.value === 'visits' ? visitsOf(b) - visitsOf(a) || a.name.localeCompare(b.name) : b.updatedAt.localeCompare(a.updatedAt)))
})

const filtering = computed(() => !!query.value.trim() || filter.value !== 'all')
function clear() {
  query.value = ''
  filter.value = 'all'
}
</script>

<template>
  <div v-if="projects.length" class="browser">
    <div class="toolbar">
      <label class="search">
        <AppIcon name="search" :size="16" />
        <input v-model="query" type="search" :placeholder="`Search ${noun}…`" :aria-label="`Search ${noun}`">
      </label>

      <div v-if="statusFilters && chips.length > 2" class="filters" role="group" :aria-label="$t('Filter by state')">
        <button v-for="chip in chips" :key="chip.key" type="button" class="chip" :class="{ 'is-active': filter === chip.key }" :aria-pressed="filter === chip.key" @click="filter = chip.key">
          <span v-if="chip.color" class="chip-dot" :style="{ background: chip.color }" />
          {{ $t(chip.label) }}
          <span class="chip-count">{{ chip.count }}</span>
        </button>
      </div>

      <div class="toolbar-end">
        <label class="select">
          <select v-model="sort" :aria-label="`Sort ${noun}`">
            <option value="last-updated">{{ $t('Last updated') }}</option>
            <option value="name">{{ $t('Name') }}</option>
            <option v-if="statusFilters" value="visits">{{ $t('Most visits') }}</option>
          </select>
          <AppIcon name="chevronDown" :size="14" />
        </label>

        <div v-if="cards" class="view-toggle" role="group" :aria-label="$t('View mode')">
          <button type="button" class="icon-btn" :class="{ 'is-active': view === 'grid' }" :aria-label="$t('Grid view')" :aria-pressed="view === 'grid'" @click="setView('grid')"><AppIcon name="grid" :size="17" /></button>
          <button type="button" class="icon-btn" :class="{ 'is-active': view === 'list' }" :aria-label="$t('List view')" :aria-pressed="view === 'list'" @click="setView('list')"><AppIcon name="list" :size="17" /></button>
        </div>
      </div>
    </div>

    <ul v-if="visible.length" class="list" :class="`is-${cards ? view : 'list'}`">
      <li v-for="project in visible" :key="project.id">
        <ProjectCard v-if="cards && view === 'grid'" :project="project" />
        <ProjectRow v-else :project="project" :health="healthOf.get(project.id) ?? null" :service="serviceOf.get(project.id) ?? null" />
      </li>
    </ul>
    <div v-else class="nomatch">
      <p>{{ $t(filtering ? 'No {0} match your filters.' : 'No {0} match.', [$t(noun)]) }}</p>
      <button v-if="filtering" type="button" class="btn btn-small" @click="clear">{{ $t('Clear filters') }}</button>
    </div>

    <p v-if="filtering && visible.length" class="count mono">{{ $t('{0} of {1}', [visible.length, projects.length]) }}</p>
  </div>

  <section v-else class="empty card">
    <span class="empty-icon"><AppIcon :name="emptyIcon" :size="22" /></span>
    <h2>{{ $t(emptyTitle) }}</h2>
    <p>{{ $t(emptyText) }}</p>
    <NuxtLink :to="newTo" class="btn btn-primary">
      <AppIcon name="plus" :size="14" />
      {{ $t(newLabel) }}
    </NuxtLink>
  </section>
</template>

<style scoped>
.browser { display: flex; flex-direction: column; gap: 14px; }
.toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.search { flex: 1 1 240px; display: flex; align-items: center; gap: 10px; height: 38px; padding: 0 12px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg); color: var(--muted); }
.search:focus-within { border-color: var(--primary-border); }
.search input { flex: 1; min-width: 0; background: none; border: 0; outline: 0; color: var(--text); font: inherit; }
.search input::placeholder { color: var(--subtle); }
.filters { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 0 11px; border-radius: 999px; border: 1px solid var(--border); background: transparent; color: var(--muted); font: inherit; font-size: 12.5px; font-weight: 500; cursor: pointer; transition: color 0.15s, background 0.15s, border-color 0.15s; }
.chip:hover { color: var(--text); }
.chip.is-active { color: var(--primary); background: var(--primary-soft); border-color: var(--primary-border); }
.chip-dot { width: 7px; height: 7px; border-radius: 50%; }
.chip-count { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; display: inline-grid; place-items: center; font-family: var(--font-mono); font-size: 10.5px; background: var(--card-hover); color: var(--muted); }
.chip.is-active .chip-count { background: var(--primary); color: #fff; }
.toolbar-end { display: flex; align-items: center; gap: 10px; margin-left: auto; }
.select { position: relative; display: inline-flex; align-items: center; height: 38px; color: var(--muted); }
.select select { appearance: none; height: 38px; padding: 0 32px 0 12px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg); color: var(--text); font: inherit; font-size: 13px; cursor: pointer; }
.select svg { position: absolute; right: 11px; pointer-events: none; }
.view-toggle { display: flex; gap: 2px; padding: 3px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg); }
.view-toggle .icon-btn { width: 30px; height: 30px; border: 0; background: none; }
.view-toggle .icon-btn.is-active { background: var(--primary-soft); color: var(--primary); }
.list { list-style: none; margin: 0; padding: 0; display: grid; gap: 16px; }
.list.is-list { gap: 0; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--card); overflow: hidden; }
.list.is-list > li + li { border-top: 1px solid var(--border); }
.list.is-grid { grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); }
.nomatch { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 44px 0; color: var(--muted); }
.count { font-size: 11.5px; color: var(--subtle); }
.empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 48px 24px; text-align: center; }
.empty-icon { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 12px; background: var(--primary-soft); border: 1px solid var(--primary-border); color: var(--primary); }
.empty h2 { margin-top: 6px; font-size: 18px; font-weight: 700; letter-spacing: -0.02em; }
.empty p { max-width: 460px; color: var(--muted); font-size: 13.5px; margin-bottom: 8px; }
@media (max-width: 720px) {
  .list.is-grid { grid-template-columns: minmax(0, 1fr); }
  .toolbar-end { margin-left: 0; width: 100%; justify-content: space-between; }
}
</style>
