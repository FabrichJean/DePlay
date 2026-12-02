<script setup lang="ts">
import type { Project } from '~/types/project'

// Ligne d'un projet dans les listes. Le lien couvre la ligne ; « Visit » et le menu sont des boutons à part.
// `health` (surveillance) et `service` (conteneur) affinent l'état : un site en panne ou un service arrêté ne s'affiche pas « Live ».
const props = defineProps<{
  project: Project
  health?: { state: 'up' | 'down' | 'unknown', uptimePercent: number | null } | null
  service?: { state: string, memory: string | null } | null
}>()

const target = computed(() => (props.project.type === 'shell' ? `/shell/${props.project.id}` : props.project.type === 'bucket' ? `/buckets/${props.project.id}` : `/projects/${props.project.id}`))
const published = computed(() => props.project.type === 'website' || props.project.type === 'webservice')

// État affiché : celui du projet, sauf si la surveillance ou le conteneur dit autre chose
const override = computed<{ label: string, color: string } | undefined>(() => {
  const project = props.project
  if (project.status !== 'live' || !published.value) return undefined
  if (props.health?.state === 'down') return { label: 'Down', color: '#f87171' }
  if (project.type === 'webservice' && props.service && props.service.state !== 'running' && props.service.state !== 'unknown') return { label: 'Stopped', color: '#f59e0b' }
  return undefined
})

// Un shell ou un bucket n'est pas « en ligne » : il est prêt
const badgeLabel = computed(() => override.value?.label ?? (!published.value && props.project.status === 'live' ? 'Ready' : undefined))

const dot = computed(() => override.value?.color)
const siteUrl = computed(() => (published.value && props.project.url && props.project.status === 'live' ? absoluteUrl(props.project.url) : ''))
const hasTraffic = computed(() => props.project.sparkline.some((value) => value > 0))

const subtitle = computed(() => {
  const project = props.project
  if (project.type === 'shell') return 'Shell workspace'
  if (project.type === 'bucket') return `${project.fileCount.toLocaleString()} file${project.fileCount === 1 ? '' : 's'} · ${formatSize(project.sizeBytes)}`
  return project.url ? project.url.replace(/^https?:\/\//, '') : 'Not deployed yet'
})
</script>

<template>
  <div class="row">
    <NuxtLink :to="target" class="main">
      <span class="sdot" :class="`is-${project.status}`" :style="dot ? { background: dot, boxShadow: `0 0 8px ${dot}66`, animation: 'none' } : undefined" :title="override?.label ?? project.status" />

      <div class="identity">
        <p class="name">{{ project.name }}</p>
        <p class="url mono">{{ $t(subtitle) }}<template v-if="project.role !== 'owner'"> · {{ $t(project.role === 'developer' ? 'shared · developer' : 'shared · viewer') }}</template></p>
      </div>

      <ProjectStatusBadge :status="project.status" :label="badgeLabel" :color="override?.color" />

      <dl v-if="published" class="stats mono">
        <div v-if="project.type === 'webservice'">
          <dt>{{ $t('memory') }}</dt>
          <dd>{{ service?.memory ? service.memory.split(' / ')[0] : '—' }}</dd>
        </div>
        <div v-else>
          <dt>{{ $t('deploys') }}</dt>
          <dd>{{ project.stats.deployments }}</dd>
        </div>
        <div>
          <dt>{{ $t('visits') }}</dt>
          <dd>{{ project.stats.visits }}</dd>
        </div>
        <div>
          <dt>{{ $t('errors') }}</dt>
          <dd :class="{ bad: project.stats.errors !== '0%' }">{{ project.stats.errors }}</dd>
        </div>
        <div>
          <dt>{{ $t('uptime') }}</dt>
          <dd :class="{ bad: health?.state === 'down' }">{{ health?.uptimePercent != null ? `${health.uptimePercent}%` : '—' }}</dd>
        </div>
      </dl>
      <p v-else-if="project.type === 'bucket'" class="plain mono">{{ formatSize(project.sizeBytes) }}</p>
      <p v-else class="plain mono">{{ $t('terminal') }}</p>

      <span class="spark" aria-hidden="true">
        <ProjectSparkline v-if="hasTraffic" :points="project.sparkline" color="#3b82f6" />
      </span>

      <span class="updated mono">{{ project.updatedLabel }}</span>
    </NuxtLink>

    <div class="actions">
      <a v-if="siteUrl" :href="siteUrl" target="_blank" rel="noopener" class="icon-btn small visit" :aria-label="`Visit ${project.name}`" :title="$t('Visit')">
        <AppIcon name="externalLink" :size="15" />
      </a>
      <ProjectMenu :project="project" />
    </div>
  </div>
</template>

<style scoped>
.row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  transition: background 0.12s;
}

.row:hover {
  background: var(--card-hover);
}

.main {
  display: grid;
  grid-template-columns: 8px minmax(0, 1.3fr) 96px minmax(0, 1.3fr) 76px 64px;
  align-items: center;
  gap: 16px;
  padding: 13px 8px 13px 18px;
  min-width: 0;
}

.actions {
  display: flex;
  align-items: center;
  gap: 2px;
  padding-right: 12px;
}

.visit {
  display: inline-grid;
  place-items: center;
}

.sdot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--subtle);
}

.sdot.is-live {
  background: var(--ok);
  box-shadow: 0 0 8px rgba(34, 199, 138, 0.55);
}

.sdot.is-building {
  background: var(--primary);
  animation: blink 1.4s ease-in-out infinite;
}

.sdot.is-attention {
  background: var(--warn);
}

.sdot.is-suspended {
  background: var(--danger);
}

@keyframes blink {
  50% {
    opacity: 0.25;
  }
}

.identity {
  min-width: 0;
}

.name {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.url {
  font-size: 11.5px;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stats {
  display: flex;
  gap: 20px;
  margin: 0;
}

.stats dt {
  font-size: 10px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--subtle);
}

.stats dd {
  margin: 1px 0 0;
  font-size: 13px;
  color: var(--text);
  white-space: nowrap;
}

.stats dd.bad {
  color: var(--danger);
}

.plain {
  font-size: 12px;
  color: var(--muted);
}

.spark {
  height: 26px;
  overflow: hidden;
}

.spark :deep(.sparkline) {
  height: 26px;
}

.updated {
  font-size: 11.5px;
  color: var(--subtle);
  text-align: right;
  white-space: nowrap;
}

@media (max-width: 1100px) {
  .spark {
    display: none;
  }

  .main {
    grid-template-columns: 8px minmax(0, 1.3fr) 96px minmax(0, 1.3fr) 64px;
  }
}

@media (max-width: 900px) {
  .main {
    grid-template-columns: 8px minmax(0, 1fr) auto;
    gap: 12px;
  }

  .stats,
  .plain,
  .updated {
    display: none;
  }
}
</style>
