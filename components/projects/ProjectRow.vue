<script setup lang="ts">
import type { Project } from '~/types/project'

defineProps<{
  project: Project
}>()
</script>

<template>
  <NuxtLink :to="project.type === 'shell' ? `/shell/${project.id}` : project.type === 'bucket' ? `/buckets/${project.id}` : `/projects/${project.id}`" class="row">
    <span class="sdot" :class="`is-${project.status}`" :title="project.status" />

    <div class="identity">
      <p class="name">{{ project.name }}</p>
      <p class="url mono">{{ project.type === 'shell' ? 'Shell workspace' : project.type === 'bucket' ? 'File storage' : project.url ? project.url.replace(/^https?:\/\//, '') : 'Not deployed yet' }}</p>
    </div>

    <ProjectStatusBadge :status="project.status" />

    <p v-if="project.type === 'bucket'" class="bucket-stats mono">{{ formatSize(project.sizeBytes) }} · {{ project.fileCount }} file{{ project.fileCount === 1 ? '' : 's' }}</p>
    <p v-else-if="project.type === 'shell'" class="bucket-stats mono">terminal</p>
    <dl v-else class="stats mono">
      <div>
        <dt>deploys</dt>
        <dd>{{ project.stats.deployments }}</dd>
      </div>
      <div>
        <dt>visits</dt>
        <dd>{{ project.stats.visits }}</dd>
      </div>
      <div>
        <dt>errors</dt>
        <dd>{{ project.stats.errors }}</dd>
      </div>
    </dl>

    <span class="updated mono">{{ project.updatedLabel }}</span>
    <AppIcon name="arrowRight" :size="14" class="go" />
  </NuxtLink>
</template>

<style scoped>
.row {
  display: grid;
  grid-template-columns: 8px minmax(0, 1.4fr) 104px minmax(0, 1fr) 72px 14px;
  align-items: center;
  gap: 18px;
  padding: 13px 18px;
  transition: background 0.12s;
}

.row:hover {
  background: var(--card-hover);
}

.row:hover .go {
  color: var(--text);
  transform: translateX(2px);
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
  gap: 22px;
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
}

.updated {
  font-size: 11.5px;
  color: var(--subtle);
  text-align: right;
  white-space: nowrap;
}

.go {
  color: var(--subtle);
  transition: color 0.15s, transform 0.15s;
}

@media (max-width: 900px) {
  .row {
    grid-template-columns: 8px minmax(0, 1fr) auto 14px;
  }

  .stats,
  .updated {
    display: none;
  }
}
.bucket-stats {
  font-size: 12px;
  color: var(--muted);
}
</style>
