<script setup lang="ts">
// Barre du haut du panneau : repli de la barre latérale, fil d'Ariane, accès rapides
const route = useRoute()
const { toggle } = useSidebar()
const { open: openPalette } = useCommandPalette()

const LABELS: Record<string, { section: string, page?: string }> = {
  '/': { section: 'Overview' },
  '/websites': { section: 'Projects', page: 'Websites' },
  '/webservices': { section: 'Projects', page: 'Web services' },
  '/deployments': { section: 'Deployments' },
  '/logs': { section: 'Logs' },
  '/usage': { section: 'Usage' },
  '/settings': { section: 'Settings' },
}

const crumbs = computed(() => {
  const path = route.path.replace(/\/$/, '') || '/'
  const exact = LABELS[path]
  if (exact) return [exact.section, ...(exact.page ? [exact.page] : [])]
  if (path.startsWith('/projects/')) return ['Projects', 'Project']
  if (path.startsWith('/deployments/')) return ['Deployments', 'Deployment']
  if (path.startsWith('/new')) return ['Projects', 'New']
  return []
})

const docsUrl = import.meta.dev ? '/docs' : 'https://deplay.fabrich.site/docs'
</script>

<template>
  <header class="topbar">
    <button type="button" class="icon-btn" aria-label="Toggle sidebar" @click="toggle">
      <AppIcon name="sidebar" :size="16" />
    </button>

    <nav class="crumbs" aria-label="Breadcrumb">
      <NuxtLink to="/" class="crumb-home" aria-label="Overview"><AppIcon name="home" :size="14" /></NuxtLink>
      <template v-for="(crumb, index) in crumbs" :key="crumb">
        <AppIcon name="chevronRight" :size="13" class="sep" />
        <span :class="{ last: index === crumbs.length - 1 }">{{ crumb }}</span>
      </template>
    </nav>

    <div class="actions">
      <button type="button" class="icon-btn" aria-label="Search" @click="openPalette"><AppIcon name="search" :size="15" /></button>
      <NuxtLink :to="docsUrl" external class="icon-btn" aria-label="Documentation"><AppIcon name="book" :size="15" /></NuxtLink>
      <NuxtLink to="/new/website" class="btn btn-primary new">
        <AppIcon name="plus" :size="14" />
        New project
      </NuxtLink>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 20px 6px;
}

.crumbs {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 13px;
  color: var(--muted);
}

.crumb-home {
  display: grid;
  place-items: center;
  color: var(--muted);
}

.crumb-home:hover {
  color: var(--text);
}

.sep {
  color: var(--subtle);
}

.last {
  color: var(--text);
  font-weight: 500;
}

.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.new {
  height: 34px;
  padding: 0 14px;
}

@media (max-width: 720px) {
  .new {
    display: none;
  }
}
</style>
