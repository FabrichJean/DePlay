<script setup lang="ts">
useHead({ title: 'Buckets · Administration · Deplay' })

const tab = ref<'buckets' | 'links'>('buckets')
const search = ref('')
const q = ref('')
const page = ref(1)
const linkPage = ref(1)
let typing: ReturnType<typeof setTimeout> | undefined
watch(search, (value) => {
  if (typing) clearTimeout(typing)
  typing = setTimeout(() => { q.value = value.trim(); page.value = 1 }, 300)
})

const { data, pending, error } = await useFetch<any>('/api/admin/buckets', { query: { q, page }, key: 'admin-buckets', watch: [q, page] })
const { data: links, refresh: refreshLinks, pending: linksPending } = await useFetch<any>('/api/admin/shares', { query: { page: linkPage }, key: 'admin-shares', watch: [linkPage] })
const { run, busy } = useAdminAction()

const target = ref<{ id: string, bucket: string, path: string } | null>(null)
async function revoke() {
  if (!target.value) return
  const result = await run(`/api/admin/shares/${target.value.id}`, { method: 'DELETE', success: 'Link revoked.' })
  target.value = null
  if (result) await refreshLinks()
}
</script>

<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h2>Buckets</h2>
        <p class="adm-sub">File storage of every account. File names and sizes are visible; file contents are not served to administrators.</p>
      </div>
    </header>

    <div class="adm-toolbar">
      <button type="button" class="adm-chip" :class="{ 'is-active': tab === 'buckets' }" @click="tab = 'buckets'">Buckets ({{ data?.total ?? '…' }})</button>
      <button type="button" class="adm-chip" :class="{ 'is-active': tab === 'links' }" @click="tab = 'links'">Public links ({{ links?.total ?? '…' }})</button>
      <input v-if="tab === 'buckets'" v-model="search" class="adm-input grow" type="search" placeholder="Search by name or owner" aria-label="Search buckets">
    </div>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <template v-if="tab === 'buckets'">
      <div class="adm-scroll" :aria-busy="pending">
        <table class="adm-table">
          <thead><tr><th>Bucket</th><th>Owner</th><th>Status</th><th class="num">Size</th><th class="num">Files</th><th class="num">Links</th><th>Updated</th></tr></thead>
          <tbody>
            <tr v-for="item in data?.items ?? []" :key="item.id">
              <td><NuxtLink :to="`/admin/buckets/${item.id}`" class="adm-link">{{ item.name }}</NuxtLink></td>
              <td><NuxtLink v-if="item.ownerId" :to="`/admin/users/${item.ownerId}`" class="adm-link">{{ item.owner?.name ?? 'Unknown account' }}</NuxtLink></td>
              <td><AdminPill :tone="item.status === 'live' ? 'ok' : 'danger'" :label="item.status" /></td>
              <td class="num">{{ adminBytes(item.bytes) }}</td>
              <td class="num">{{ item.files }}</td>
              <td class="num">{{ item.shares }}</td>
              <td class="nowrap">{{ adminAgo(item.updatedAt) }}</td>
            </tr>
            <tr v-if="data && !data.items.length"><td colspan="7" class="adm-empty">No bucket.</td></tr>
          </tbody>
        </table>
      </div>
      <AdminPager v-if="data" v-model:page="page" :page-size="data.pageSize" :total="data.total" />
    </template>

    <template v-else>
      <div class="adm-scroll" :aria-busy="linksPending">
        <table class="adm-table">
          <thead><tr><th>File</th><th>Link</th><th>Owner</th><th class="num">Downloads</th><th>Expires</th><th /></tr></thead>
          <tbody>
            <tr v-for="item in links?.items ?? []" :key="item.id">
              <td><div class="adm-cell"><span class="main">{{ item.path }}</span><NuxtLink :to="`/admin/buckets/${item.bucketId}`" class="meta adm-link">{{ item.bucket }}</NuxtLink></div></td>
              <td class="adm-mono">{{ item.link }}</td>
              <td><NuxtLink :to="`/admin/users/${item.owner.id}`" class="adm-link">{{ item.owner.name }}</NuxtLink></td>
              <td class="num">{{ item.downloads }}</td>
              <td class="nowrap">{{ item.expiresAt ? adminDate(item.expiresAt) : 'never' }}</td>
              <td class="actions"><button type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="target = { id: item.id, bucket: item.bucket, path: item.path }">Revoke</button></td>
            </tr>
            <tr v-if="links && !links.items.length"><td colspan="6" class="adm-empty">No public link.</td></tr>
          </tbody>
        </table>
      </div>
      <AdminPager v-if="links" v-model:page="linkPage" :page-size="links.pageSize" :total="links.total" />
    </template>

    <ConfirmDialog :open="target !== null" title="Revoke this public link" :message="`${target?.path ?? ''} in ${target?.bucket ?? ''} is no longer reachable by this link.`" confirm-label="Revoke" danger :busy="busy" @cancel="target = null" @confirm="revoke" />
  </div>
</template>
