<script setup lang="ts">
useHead({ title: 'Projects · Administration · Deplay' })

const route = useRoute()
const types = [{ key: 'all', label: 'All types' }, { key: 'website', label: 'Websites' }, { key: 'webservice', label: 'Services' }, { key: 'shell', label: 'Shells' }, { key: 'bucket', label: 'Buckets' }]
const statuses = [{ key: 'all', label: 'Any status' }, { key: 'live', label: 'Live' }, { key: 'building', label: 'Building' }, { key: 'attention', label: 'Attention' }, { key: 'suspended', label: 'Suspended' }]
const pick = (value: unknown, list: { key: string }[]) => (typeof value === 'string' && list.some((item) => item.key === value) ? value : 'all')

const type = ref(pick(route.query.type, types))
const status = ref(pick(route.query.status, statuses))
const sort = ref('updated')
const search = ref('')
const q = ref('')
const page = ref(1)
const owner = ref(typeof route.query.owner === 'string' ? route.query.owner : '')

let typing: ReturnType<typeof setTimeout> | undefined
watch(search, (value) => {
  if (typing) clearTimeout(typing)
  typing = setTimeout(() => { q.value = value.trim(); page.value = 1 }, 300)
})
watch([type, status, sort, owner], () => { page.value = 1 })

const { data, pending, error } = await useFetch<any>('/api/admin/projects', { query: { q, type, status, sort, owner, page }, key: 'admin-projects', watch: [q, type, status, sort, owner, page] })

const tone = (value: string) => (value === 'live' ? 'ok' : value === 'building' ? 'info' : 'danger')
</script>

<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h2>Projects</h2>
        <p class="adm-sub">Websites, web services, shells and buckets of every account.</p>
      </div>
    </header>

    <div class="adm-toolbar">
      <input v-model="search" class="adm-input grow" type="search" placeholder="Search by name, repository, owner or identifier" aria-label="Search projects">
      <select v-model="type" class="adm-select" aria-label="Type"><option v-for="item in types" :key="item.key" :value="item.key">{{ item.label }}</option></select>
      <select v-model="status" class="adm-select" aria-label="Status"><option v-for="item in statuses" :key="item.key" :value="item.key">{{ item.label }}</option></select>
      <select v-model="sort" class="adm-select" aria-label="Sort"><option value="updated">Recently updated</option><option value="created">Newest</option><option value="size">Largest</option><option value="name">Name</option></select>
      <button v-if="owner" type="button" class="adm-chip is-active" @click="owner = ''">Owner filter ✕</button>
    </div>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <div class="adm-scroll" :aria-busy="pending">
      <table class="adm-table">
        <thead><tr><th>Project</th><th>Type</th><th>Status</th><th>Owner</th><th class="num">Size</th><th class="num">Deploys</th><th>Updated</th></tr></thead>
        <tbody>
          <tr v-for="item in data?.items ?? []" :key="item.id">
            <td>
              <NuxtLink :to="`/admin/projects/${item.id}`" class="adm-cell adm-link">
                <span class="main">{{ item.name }}</span>
                <span class="meta">{{ item.repository || item.url.replace(/^https?:\/\//, '') || item.id }}</span>
              </NuxtLink>
            </td>
            <td>{{ item.type }}</td>
            <td><AdminPill :tone="tone(item.status)" :label="item.status" /></td>
            <td>
              <NuxtLink v-if="item.ownerId" :to="`/admin/users/${item.ownerId}`" class="adm-cell adm-link">
                <span class="main">{{ item.owner?.name ?? 'Unknown account' }}</span>
                <span class="meta">{{ item.owner?.email || item.ownerId }}</span>
              </NuxtLink>
              <span v-else class="adm-muted">No owner</span>
            </td>
            <td class="num">{{ adminBytes(item.bytes) }}</td>
            <td class="num">{{ item.deployments }}</td>
            <td class="nowrap">{{ adminAgo(item.updatedAt) }}</td>
          </tr>
          <tr v-if="data && !data.items.length"><td colspan="7" class="adm-empty">No project matches.</td></tr>
        </tbody>
      </table>
    </div>

    <AdminPager v-if="data" v-model:page="page" :page-size="data.pageSize" :total="data.total" />
  </div>
</template>
