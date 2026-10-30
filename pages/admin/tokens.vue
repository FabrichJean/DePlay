<script setup lang="ts">
useHead({ title: 'Tokens · Administration · Deplay' })

const route = useRoute()
const filters = [{ key: 'all', label: 'All' }, { key: 'shell', label: 'With shell access' }, { key: 'unused', label: 'Never used' }, { key: 'stale', label: 'Unused for 90 days' }]
const filter = ref(typeof route.query.filter === 'string' && filters.some((item) => item.key === route.query.filter) ? String(route.query.filter) : 'all')
const page = ref(1)
watch(filter, () => { page.value = 1 })

const { data, refresh, pending, error } = await useFetch<any>('/api/admin/tokens', { query: { filter, page }, key: 'admin-tokens', watch: [filter, page] })
const { run, busy } = useAdminAction()

const target = ref<{ id: string, name: string, owner: string } | null>(null)
async function revoke() {
  if (!target.value) return
  const result = await run(`/api/admin/tokens/${target.value.id}`, { method: 'DELETE', success: 'Token revoked.' })
  target.value = null
  if (result) await refresh()
}
</script>

<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h2>CLI tokens</h2>
        <p class="adm-sub">Personal tokens used by <span class="adm-mono">deplay-cli</span>. Only the first characters are stored in clear; the token itself is hashed.</p>
      </div>
    </header>

    <div class="adm-toolbar">
      <button v-for="item in filters" :key="item.key" type="button" class="adm-chip" :class="{ 'is-active': filter === item.key }" :aria-pressed="filter === item.key" @click="filter = item.key">{{ item.label }}</button>
    </div>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <div class="adm-scroll" :aria-busy="pending">
      <table class="adm-table">
        <thead><tr><th>Token</th><th>Owner</th><th>Shell access</th><th>Last used</th><th>Created</th><th /></tr></thead>
        <tbody>
          <tr v-for="item in data?.items ?? []" :key="item.id">
            <td><div class="adm-cell"><span class="main">{{ item.name }}</span><span class="meta adm-mono">{{ item.prefix }}…<template v-if="item.allowAdmin"> · administration, expires {{ adminDate(item.expiresAt) }}</template></span></div></td>
            <td><NuxtLink :to="`/admin/users/${item.owner.id}`" class="adm-link">{{ item.owner.name }}</NuxtLink></td>
            <td><AdminPill v-if="item.allowAdmin" tone="danger" label="Admin" /><AdminPill v-else :tone="item.allowShell ? 'warn' : 'muted'" :label="item.allowShell ? 'Yes' : 'No'" /></td>
            <td class="nowrap">{{ adminAgo(item.lastUsedAt) }}</td>
            <td class="nowrap">{{ adminDate(item.createdAt) }}</td>
            <td class="actions"><button type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="target = { id: item.id, name: item.name, owner: item.owner.name }">Revoke</button></td>
          </tr>
          <tr v-if="data && !data.items.length"><td colspan="6" class="adm-empty">No token matches.</td></tr>
        </tbody>
      </table>
    </div>

    <AdminPager v-if="data" v-model:page="page" :page-size="data.pageSize" :total="data.total" />

    <ConfirmDialog :open="target !== null" :title="`Revoke ${target?.name ?? ''}`" :message="`The token of ${target?.owner ?? ''} stops working immediately.`" confirm-label="Revoke" danger :busy="busy" @cancel="target = null" @confirm="revoke" />
  </div>
</template>
