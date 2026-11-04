<script setup lang="ts">
import type { Deployment } from '~/types/deployment'
import type { Project } from '~/types/project'

defineProps<{
  deployment: Pick<
    Deployment,
    'name' | 'description' | 'type' | 'runtime' | 'environment' | 'url' | 'branch' | 'commit' | 'deployedAt' | 'status'
  >
  /** Projet propriétaire : permet le menu Visit / Redeploy / Delete */
  project?: Project
}>()
</script>

<template>
  <header class="header">
    <div class="top">
      <NuxtLink to="/websites" class="back-link">
        <AppIcon name="arrowLeft" :size="14" />
        {{ $t('Projects') }}
      </NuxtLink>

      <div class="actions">
        <a v-if="deployment.url" class="btn" :href="absoluteUrl(deployment.url)" target="_blank" rel="noopener">
          {{ $t('Visit') }}
          <AppIcon name="externalLink" :size="13" />
        </a>
        <NuxtLink v-if="project" :to="`/shell/${project.id}`" class="btn">
          <AppIcon name="terminal" :size="13" />
          {{ $t('Shell') }}
        </NuxtLink>
        <ProjectMenu v-if="project" :project="project" :show-manage="false" />
        <button v-else class="icon-btn" type="button" :aria-label="$t('More actions')">
          <AppIcon name="more" :size="16" />
        </button>
      </div>
    </div>

    <div class="title-row">
      <h1>{{ deployment.name }}</h1>
      <span class="state" :class="`is-${deployment.status}`">
        <span class="sdot" />
        {{ $t(deployment.status === 'deployed' ? 'Deployed' : deployment.status === 'building' ? 'Building' : 'Failed') }}
      </span>
      <time class="when">{{ deployment.deployedAt }}</time>
    </div>

    <p class="meta mono">{{ deployment.type }} · {{ deployment.runtime }} · {{ deployment.environment }}</p>

    <p v-if="deployment.description" class="description">{{ $t(deployment.description) }}</p>

    <div class="chips">
      <a v-if="deployment.url" class="chip" :href="absoluteUrl(deployment.url)" target="_blank" rel="noopener">
        <AppIcon name="link" :size="13" />
        {{ deployment.url }}
      </a>
      <span class="chip">
        <AppIcon name="gitBranch" :size="13" />
        {{ deployment.branch }}
      </span>
      <span v-if="deployment.commit" class="chip">
        <AppIcon name="commit" :size="13" />
        {{ deployment.commit }}
      </span>
    </div>
  </header>
</template>

<style scoped>
.header {
  display: flex;
  flex-direction: column;
}

.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 11.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  transition: color 0.15s;
}

.back-link:hover {
  color: var(--text);
}

.actions {
  display: flex;
  gap: 8px;
}

.title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 14px;
}

h1 {
  font-size: 28px;
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.15;
}

.state {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 24px;
  padding: 0 9px;
  border-radius: 5px;
  border: 1px solid var(--border-strong);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.04em;
  color: var(--muted);
}

.sdot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--subtle);
}

.state.is-deployed {
  color: var(--ok);
  border-color: rgba(34, 199, 138, 0.28);
  background: rgba(34, 199, 138, 0.06);
}

.state.is-deployed .sdot {
  background: var(--ok);
  box-shadow: 0 0 8px rgba(34, 199, 138, 0.6);
}

.state.is-building {
  color: var(--primary);
  border-color: var(--primary-border);
  background: var(--primary-soft);
}

.state.is-building .sdot {
  background: var(--primary);
  animation: blink 1.4s ease-in-out infinite;
}

.state.is-failed {
  color: var(--danger);
  border-color: rgba(248, 113, 113, 0.3);
  background: rgba(248, 113, 113, 0.06);
}

.state.is-failed .sdot {
  background: var(--danger);
}

@keyframes blink {
  50% {
    opacity: 0.25;
  }
}

.when {
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--subtle);
}

.meta {
  margin-top: 8px;
  color: var(--subtle);
  font-size: 12px;
}

.description {
  margin-top: 14px;
  color: var(--muted);
  font-size: 14px;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  padding: 0 11px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--card);
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 12px;
}

a.chip:hover {
  color: var(--text);
  border-color: var(--border-strong);
}
</style>
