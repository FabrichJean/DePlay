<script setup lang="ts">
useHead({ title: 'Activity · Administration · Deplay' })

const route = useRoute()
const search = ref('')
const q = ref('')
const kind = ref('')
const action = ref('')
const status = ref('')
const userId = ref(typeof route.query.userId === 'string' ? route.query.userId : '')
const ip = ref(typeof route.query.ip === 'string' ? route.query.ip : '')
const noise = ref(false)
const from = ref('')
const to = ref('')
const page = ref(1)

let typing: ReturnType<typeof setTimeout> | undefined
watch(search, (value) => {
  if (typing) clearTimeout(typing)
  typing = setTimeout(() => { q.value = value.trim(); page.value = 1 }, 300)
})
watch([kind, action, status, userId, ip, noise, from, to], () => { page.value = 1 })

const query = computed(() => ({
  q: q.value, kind: kind.value, action: action.value, status: status.value, userId: userId.value, ip: ip.value, noise: noise.value ? '1' : '',
  from: from.value ? new Date(from.value).toISOString() : '', to: to.value ? new Date(`${to.value}T23:59:59`).toISOString() : '', page: page.value,
}))
const { data, pending, error } = await useFetch<any>('/api/admin/activity', { query, key: 'admin-activity', watch: [query] })

const open = ref<number | null>(null)
const exportUrl = (format: 'csv' | 'json') => `/api/admin/activity/export?${new URLSearchParams(Object.entries({ ...query.value, page: '', format }).filter(([, value]) => value !== '' && value !== undefined).map(([key, value]) => [key, String(value)])).toString()}`

const kinds = [{ key: '', label: 'Every kind' }, { key: 'event', label: 'Business events' }, { key: 'request', label: 'API requests' }, { key: 'page', label: 'Page views' }]
const groups = [{ key: '', label: 'Every action' }, { key: 'project.', label: 'Projects' }, { key: 'deployment.', label: 'Deployments' }, { key: 'token.', label: 'Tokens' }, { key: 'github.', label: 'GitHub' }, { key: 'domain.', label: 'Domains' }, { key: 'env.', label: 'Variables' }, { key: 'shell.', label: 'Shells' }, { key: 'team.', label: 'Teams' }, { key: 'bucket.', label: 'Buckets' }, { key: 'http.', label: 'HTTP requests' }, { key: 'page.', label: 'Pages' }]
const statuses = [{ key: '', label: 'Any status' }, { key: '2', label: '2xx' }, { key: '3', label: '3xx' }, { key: '4', label: '4xx' }, { key: '5', label: '5xx' }, { key: '401', label: '401' }, { key: '403', label: '403' }]
const tone = (code: number) => (code >= 500 ? 'danger' : code >= 400 ? 'warn' : '')
</script>

<template>
  <div class="adm-page">
    <AuditTabs />
    <header class="adm-head">
      <div>
        <h2>User activity</h2>
        <p class="adm-sub">Every request and detailed event from the people using the platform, kept permanently. Passwords, tokens, variable values and file contents are never recorded.</p>
      </div>
      <div class="adm-actions">
        <a :href="exportUrl('csv')" class="btn btn-small"><AppIcon name="download" :size="13" /> CSV</a>
        <a :href="exportUrl('json')" class="btn btn-small"><AppIcon name="download" :size="13" /> JSON</a>
      </div>
    </header>

    <div class="adm-toolbar">
      <input v-model="search" class="adm-input grow" type="search" placeholder="Search action, path, target, address or user id" aria-label="Search the activity">
      <select v-model="kind" class="adm-select" aria-label="Kind"><option v-for="item in kinds" :key="item.key" :value="item.key">{{ item.label }}</option></select>
      <select v-model="action" class="adm-select" aria-label="Action"><option v-for="group in groups" :key="group.key" :value="group.key">{{ group.label }}</option></select>
      <select v-model="status" class="adm-select" aria-label="Status"><option v-for="item in statuses" :key="item.key" :value="item.key">{{ item.label }}</option></select>
      <label class="adm-muted" style="font-size: 12.5px">From <input v-model="from" class="adm-input" type="date"></label>
      <label class="adm-muted" style="font-size: 12.5px">To <input v-model="to" class="adm-input" type="date"></label>
      <label class="adm-muted" style="font-size: 12.5px"><input v-model="noise" type="checkbox"> Show polling</label>
      <button v-if="userId" type="button" class="adm-chip is-active" @click="userId = ''">User filter ✕</button>
      <button v-if="ip" type="button" class="adm-chip is-active" @click="ip = ''">Address filter ✕</button>
    </div>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <div class="adm-scroll" :aria-busy="pending">
      <table class="adm-table">
        <thead><tr><th>When</th><th>User</th><th>Action</th><th>Target / path</th><th>Status</th><th>Address</th><th /></tr></thead>
        <tbody>
          <template v-for="entry in data?.items ?? []" :key="entry.id">
            <tr>
              <td class="nowrap">{{ adminDate(entry.at) }}</td>
              <td>
                <button v-if="entry.userId" type="button" class="adm-link" @click="userId = entry.userId">{{ entry.user.split(' <')[0] }}</button>
                <span v-else class="adm-muted">Visitor</span>
                <span v-if="entry.via === 'token'" class="adm-muted" style="font-size: 11.5px"> · CLI {{ entry.tokenName }}</span>
              </td>
              <td class="adm-mono">{{ entry.action }}</td>
              <td><div class="adm-cell"><span class="main">{{ entry.target || entry.path }}</span><span class="meta adm-mono">{{ entry.target ? `${entry.targetType} ${shortId(entry.targetId)}` : entry.method }}</span></div></td>
              <td><span :class="['adm-mono', tone(entry.status)]">{{ entry.status || '—' }}</span><span v-if="entry.durationMs" class="adm-muted" style="font-size: 11.5px"> · {{ entry.durationMs }} ms</span></td>
              <td class="adm-mono"><button v-if="entry.ip" type="button" class="adm-link" @click="ip = entry.ip">{{ entry.ip }}</button><template v-else>—</template></td>
              <td class="actions"><button type="button" class="btn btn-small" :aria-expanded="open === entry.id" @click="open = open === entry.id ? null : entry.id">Details</button></td>
            </tr>
            <tr v-if="open === entry.id">
              <td colspan="7"><pre class="adm-log">{{ JSON.stringify(entry.details, null, 2) }}</pre><p class="adm-muted" style="font-size: 12px; margin-top: 6px">#{{ entry.id }} · {{ entry.kind }} · {{ entry.method }} {{ entry.path }} · {{ entry.userId || 'visitor' }} · {{ entry.userAgent }}</p></td>
            </tr>
          </template>
          <tr v-if="data && !data.items.length"><td colspan="7" class="adm-empty">No activity matches.</td></tr>
        </tbody>
      </table>
    </div>

    <AdminPager v-if="data" v-model:page="page" :page-size="data.pageSize" :total="data.total" />
  </div>
</template>

<style scoped>
.adm-link { background: none; border: 0; padding: 0; color: inherit; font: inherit; cursor: pointer; text-decoration: underline dotted; }
.warn { color: var(--warning, #f59e0b); }
.danger { color: var(--danger); }
</style>
