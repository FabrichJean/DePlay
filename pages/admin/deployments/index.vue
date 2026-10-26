<script setup lang="ts">
useHead({ title: 'Deployments · Administration · Deplay' })

const route = useRoute()
const statuses = [{ key: 'all', label: 'All' }, { key: 'queued', label: 'Queued' }, { key: 'building', label: 'Building' }, { key: 'deployed', label: 'Deployed' }, { key: 'failed', label: 'Failed' }]
const status = ref(typeof route.query.status === 'string' && statuses.some((item) => item.key === route.query.status) ? String(route.query.status) : 'all')
const project = ref(typeof route.query.project === 'string' ? route.query.project : '')
const search = ref('')
const q = ref('')
const page = ref(1)

let typing: ReturnType<typeof setTimeout> | undefined
watch(search, (value) => {
  if (typing) clearTimeout(typing)
  typing = setTimeout(() => { q.value = value.trim(); page.value = 1 }, 300)
})
watch([status, project], () => { page.value = 1 })

const { data, refresh, pending, error } = await useFetch<any>('/api/admin/deployments', { query: { q, status, project, page }, key: 'admin-deployments', watch: [q, status, project, page] })
const { run, busy } = useAdminAction()

// La file bouge : relecture toutes les 5 secondes
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => refresh(), 5000) })
onBeforeUnmount(() => { if (timer) clearInterval(timer) })

const tone = (value: string) => (value === 'deployed' ? 'ok' : value === 'failed' ? 'danger' : value === 'queued' ? 'warn' : 'info')

async function cancel(id: string) {
  if (await run(`/api/admin/deployments/${id}/cancel`, { success: 'Deployment cancelled.' })) await refresh()
}

const pruneOpen = ref(false)
const pruneDays = ref(30)
async function prune() {
  const result = await run<{ deleted: number }>('/api/admin/deployments/prune', { body: { olderThanDays: pruneDays.value }, success: (r) => `${r.deleted} failed deployment(s) deleted.` })
  pruneOpen.value = false
  if (result) await refresh()
}
</script>

<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h2>Deployments</h2>
        <p class="adm-sub">The build queue and the history of every deployment.</p>
      </div>
      <div class="adm-actions"><button type="button" class="btn btn-small" @click="pruneOpen = true">Clean up failed…</button></div>
    </header>

    <div v-if="data && !data.worker.alive" class="adm-banner danger" role="alert"><AppIcon name="alert" :size="15" /><span>The build worker is not reporting. Queued builds are not processed.</span></div>
    <div v-else-if="data?.worker.paused" class="adm-banner warn" role="status"><AppIcon name="pause" :size="15" /><span>Builds are paused (Settings). Queued builds wait.</span></div>

    <section v-if="data?.worker.active.length" class="adm-card">
      <h3>Running now ({{ data.worker.active.length }} / {{ data.worker.max ?? '—' }})</h3>
      <ul class="running">
        <li v-for="build in data.worker.active" :key="build.deploymentId">
          <NuxtLink :to="`/admin/deployments/${build.deploymentId}`" class="adm-link">{{ build.name }}</NuxtLink>
          <span class="adm-muted">started {{ adminAgo(build.startedAt) }}</span>
          <button type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="cancel(build.deploymentId)">Stop</button>
        </li>
      </ul>
    </section>

    <div class="adm-toolbar">
      <input v-model="search" class="adm-input grow" type="search" placeholder="Search by project, commit or identifier" aria-label="Search deployments">
      <button v-for="item in statuses" :key="item.key" type="button" class="adm-chip" :class="{ 'is-active': status === item.key }" :aria-pressed="status === item.key" @click="status = item.key">{{ item.label }}</button>
      <button v-if="project" type="button" class="adm-chip is-active" @click="project = ''">Project filter ✕</button>
    </div>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <div class="adm-scroll" :aria-busy="pending">
      <table class="adm-table">
        <thead><tr><th>Project</th><th>Status</th><th>Owner</th><th>Branch</th><th>Duration</th><th>When</th><th /></tr></thead>
        <tbody>
          <tr v-for="item in data?.items ?? []" :key="item.id">
            <td>
              <NuxtLink :to="`/admin/deployments/${item.id}`" class="adm-cell adm-link">
                <span class="main">{{ item.name }}</span>
                <span class="meta adm-mono">{{ shortId(item.id) }}</span>
              </NuxtLink>
            </td>
            <td><AdminPill :tone="tone(item.status)" :label="item.status" /></td>
            <td>
              <NuxtLink v-if="item.ownerId" :to="`/admin/users/${item.ownerId}`" class="adm-link">{{ item.owner?.name ?? shortId(item.ownerId) }}</NuxtLink>
              <span v-else class="adm-muted">—</span>
            </td>
            <td>{{ item.branch || '—' }}</td>
            <td>{{ item.duration && item.duration !== '—' ? item.duration : '' }}</td>
            <td class="nowrap">{{ adminAgo(item.createdAt) }}</td>
            <td class="actions"><button v-if="item.status === 'queued' || item.status === 'building'" type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="cancel(item.id)">Cancel</button></td>
          </tr>
          <tr v-if="data && !data.items.length"><td colspan="7" class="adm-empty">No deployment matches.</td></tr>
        </tbody>
      </table>
    </div>

    <AdminPager v-if="data" v-model:page="page" :page-size="data.pageSize" :total="data.total" />

    <ConfirmDialog :open="pruneOpen" title="Delete old failed deployments" message="Failed deployments older than the chosen age are removed from the history. The latest deployment of each project is always kept." confirm-label="Delete" danger :busy="busy" @cancel="pruneOpen = false" @confirm="prune">
      <div class="adm-field">
        <label for="days">Older than (days)</label>
        <input id="days" v-model.number="pruneDays" class="adm-input" type="number" min="1" max="3650">
      </div>
    </ConfirmDialog>
  </div>
</template>

<style scoped>
.running {
  list-style: none;
  margin: 0;
  padding: 0;
}

.running li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 0;
  border-bottom: 1px solid var(--border);
}

.running li:last-child {
  border-bottom: 0;
}

.running li > :nth-child(2) {
  flex: 1;
}
</style>
