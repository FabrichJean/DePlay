<script setup lang="ts">
import limitsConfig from '~/config/limits.json'

const { data: platform } = usePlatform()
const maxShells = computed(() => platform.value?.limits.maxShellProjects ?? limitsConfig.maxShellProjectsPerUser)

const { isLoaded, isSignedIn } = useAuth()
const { data } = await useProjects()

useHead({
  title: () => (isSignedIn.value ? 'Shells · Deplay' : 'Deplay'),
})

const query = ref('')

// Seuls les projets de type shell : sites et web services ont leurs pages
const projects = computed(() => (data.value?.projects ?? []).filter((project) => project.type === 'shell'))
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
      <h1>Shells</h1>
      <p class="subtitle">
        A terminal on a permanent workspace, with no deployment of its own · {{ projects.length }} / {{ maxShells }} used.
        Deploy a folder of it as a web service from the shell.
      </p>
    </header>

    <label class="search">
      <AppIcon name="search" :size="18" />
      <input v-model="query" type="search" placeholder="Search shells...">
    </label>

    <ul v-if="visibleProjects.length" class="list">
      <li v-for="project in visibleProjects" :key="project.id">
        <ProjectRow :project="project" />
      </li>
    </ul>
    <div v-else class="empty">
      <p v-if="projects.length">No shells match your search.</p>
      <template v-else>
        <p>You have no shell yet.</p>
        <NuxtLink to="/new/shell" class="btn btn-primary">
          <AppIcon name="plus" :size="14" />
          New shell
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
  max-width: 720px;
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
