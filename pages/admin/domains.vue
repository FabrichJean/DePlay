<script setup lang="ts">
useHead({ title: 'Domains · Administration · Deplay' })

const filters = [{ key: 'all', label: 'All' }, { key: 'active', label: 'Active' }, { key: 'pending', label: 'Pending' }, { key: 'error', label: 'In error' }, { key: 'expiring', label: 'Expiring in 14 days' }]
const filter = ref('all')
const page = ref(1)
watch(filter, () => { page.value = 1 })

const { data, refresh, pending, error } = await useFetch<any>('/api/admin/domains', { query: { filter, page }, key: 'admin-domains', watch: [filter, page] })
const { run, busy } = useAdminAction()

const target = ref<{ id: string, domain: string } | null>(null)
async function remove() {
  if (!target.value) return
  const result = await run(`/api/admin/domains/${target.value.id}`, { method: 'DELETE', success: 'Domain removed.' })
  target.value = null
  if (result) await refresh()
}

const tone = (status: string) => (status === 'active' ? 'ok' : status === 'error' ? 'danger' : 'warn')
</script>

<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h2>Custom domains</h2>
        <p class="adm-sub">Domains users attached to their projects. Ownership is proven by a DNS record; certificates come from Let's Encrypt and renew by themselves.</p>
      </div>
    </header>

    <div v-if="data && !data.ready" class="adm-banner warning" role="status">
      Custom domains are not enabled on this server: {{ data.readyDetail }}. Run <span class="adm-mono">sudo /opt/deplay/deploy/setup-domains.sh</span> once on the server.
    </div>

    <div class="adm-toolbar">
      <button v-for="item in filters" :key="item.key" type="button" class="adm-chip" :class="{ 'is-active': filter === item.key }" :aria-pressed="filter === item.key" @click="filter = item.key">{{ item.label }}</button>
    </div>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <div class="adm-scroll" :aria-busy="pending">
      <table class="adm-table">
        <thead><tr><th>Domain</th><th>Project</th><th>Owner</th><th>Status</th><th>Certificate</th><th>Added</th><th /></tr></thead>
        <tbody>
          <tr v-for="item in data?.items ?? []" :key="item.id">
            <td><div class="adm-cell"><a class="main adm-link" :href="`https://${item.domain}`" target="_blank" rel="noopener">{{ item.domain }}</a><span v-if="item.detail" class="meta">{{ item.detail }}</span></div></td>
            <td><NuxtLink v-if="item.project" :to="`/admin/projects/${item.project.id}`" class="adm-link">{{ item.project.name }}</NuxtLink><span v-else class="adm-muted">deleted</span></td>
            <td><NuxtLink v-if="item.owner" :to="`/admin/users/${item.owner.id}`" class="adm-link">{{ item.owner.name }}</NuxtLink></td>
            <td><AdminPill :tone="tone(item.status)" :label="item.status" /></td>
            <td class="nowrap">{{ item.certExpiresAt ? `until ${adminDate(item.certExpiresAt)}` : '—' }}</td>
            <td class="nowrap">{{ adminAgo(item.createdAt) }}</td>
            <td class="actions"><button type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="target = { id: item.id, domain: item.domain }">Remove</button></td>
          </tr>
          <tr v-if="data && !data.items.length"><td colspan="7" class="adm-empty">No domain matches.</td></tr>
        </tbody>
      </table>
    </div>

    <AdminPager v-if="data" v-model:page="page" :page-size="data.pageSize" :total="data.total" />

    <ConfirmDialog :open="target !== null" :title="`Remove ${target?.domain ?? ''}`" message="The domain stops serving the project. Its web server configuration and certificate are deleted within a minute." confirm-label="Remove" danger :busy="busy" @cancel="target = null" @confirm="remove" />
  </div>
</template>
