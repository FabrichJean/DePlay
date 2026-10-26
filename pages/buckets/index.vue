<script setup lang="ts">
import limitsConfig from '~/config/limits.json'

const { data: platform } = usePlatform()
const maxBuckets = computed(() => platform.value?.limits.maxBuckets ?? limitsConfig.maxBucketsPerUser)

const { isLoaded, isSignedIn } = useAuth()
const { data } = await useProjects()

useHead({ title: () => (isSignedIn.value ? 'Buckets · Deplay' : 'Deplay') })

const query = ref('')

// Seuls les buckets : sites, services et shells ont leurs pages
const projects = computed(() => (data.value?.projects ?? []).filter((project) => project.type === 'bucket'))
const totalBytes = computed(() => projects.value.reduce((sum, project) => sum + project.sizeBytes, 0))
const visibleProjects = computed(() => {
  const q = query.value.trim().toLowerCase()
  return projects.value
    .filter((project) => !q || project.name.toLowerCase().includes(q))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
})
</script>

<template>
  <div v-if="isSignedIn" class="page">
    <header>
      <h1>Buckets</h1>
      <p class="subtitle">
        File storage with a file manager: upload, organise, preview and share files · {{ projects.length }} / {{ maxBuckets }} used
        <template v-if="projects.length"> · {{ formatSize(totalBytes) }} stored (counts toward your storage limit)</template>
      </p>
    </header>

    <label class="search">
      <AppIcon name="search" :size="18" />
      <input v-model="query" type="search" placeholder="Search buckets...">
    </label>

    <ul v-if="visibleProjects.length" class="list">
      <li v-for="project in visibleProjects" :key="project.id">
        <ProjectRow :project="project" />
      </li>
    </ul>
    <div v-else class="empty">
      <p v-if="projects.length">No buckets match your search.</p>
      <template v-else>
        <p>You have no bucket yet.</p>
        <NuxtLink to="/new/bucket" class="btn btn-primary">
          <AppIcon name="plus" :size="14" />
          New bucket
        </NuxtLink>
      </template>
    </div>
  </div>

  <LandingHero v-else-if="isLoaded" />
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

h1 {
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.025em;
}

.subtitle {
  margin-top: 4px;
  max-width: 760px;
  color: var(--muted);
}

.search {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 40px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg);
  color: var(--muted);
}

.search:focus-within {
  border-color: var(--primary-border);
}

.search input {
  flex: 1;
  min-width: 0;
  background: none;
  border: 0;
  outline: 0;
  color: var(--text);
}

.list {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card);
  overflow: hidden;
}

.list > li + li {
  border-top: 1px solid var(--border);
}

.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 48px 0;
  color: var(--muted);
}
</style>
