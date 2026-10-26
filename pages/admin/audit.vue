<script setup lang="ts">
useHead({ title: 'Audit · Administration · Deplay' })

const route = useRoute()
const search = ref('')
const q = ref('')
const action = ref('')
const targetType = ref(typeof route.query.targetType === 'string' ? route.query.targetType : '')
const targetId = ref(typeof route.query.targetId === 'string' ? route.query.targetId : '')
const from = ref('')
const to = ref('')
const page = ref(1)

let typing: ReturnType<typeof setTimeout> | undefined
watch(search, (value) => {
  if (typing) clearTimeout(typing)
  typing = setTimeout(() => { q.value = value.trim(); page.value = 1 }, 300)
})
watch([action, targetType, targetId, from, to], () => { page.value = 1 })

const query = computed(() => ({ q: q.value, action: action.value, targetType: targetType.value, targetId: targetId.value, from: from.value ? new Date(from.value).toISOString() : '', to: to.value ? new Date(`${to.value}T23:59:59`).toISOString() : '', page: page.value }))
const { data, pending, error } = await useFetch<any>('/api/admin/audit', { query, key: 'admin-audit', watch: [query] })

const open = ref<number | null>(null)

const { fail } = useToasts()
const verify = ref<{ ok: boolean, checked: number, brokenAt: number | null, reason: string } | null>(null)
const verifying = ref(false)
async function check() {
  verifying.value = true
  try { verify.value = await $fetch('/api/admin/audit/verify') } catch (e) { fail(errorText(e)) } finally { verifying.value = false }
}

const exportUrl = (format: 'csv' | 'json') => `/api/admin/audit/export?${new URLSearchParams(Object.entries({ ...query.value, page: '', format }).filter(([, value]) => value !== '' && value !== undefined).map(([key, value]) => [key, String(value)])).toString()}`

const groups = [{ key: '', label: 'Every action' }, { key: 'user.', label: 'Users' }, { key: 'project.', label: 'Projects' }, { key: 'deployment.', label: 'Deployments' }, { key: 'container.', label: 'Containers' }, { key: 'shell.', label: 'Shells' }, { key: 'bucket.', label: 'Buckets' }, { key: 'token.', label: 'Tokens' }, { key: 'storage.', label: 'Storage' }, { key: 'settings.', label: 'Settings' }, { key: 'system.', label: 'System' }]
</script>

<template>
  <div class="adm-page">
    <AuditTabs />
    <header class="adm-head">
      <div>
        <h2>Audit log</h2>
        <p class="adm-sub">Every administration action, with who did it, from where, and what changed. Entries are chained by hash; none can be edited or deleted from the application.</p>
      </div>
      <div class="adm-actions">
        <button type="button" class="btn btn-small" :disabled="verifying" @click="check"><AppIcon name="shield" :size="13" /> {{ verifying ? 'Checking…' : 'Verify integrity' }}</button>
        <a :href="exportUrl('csv')" class="btn btn-small"><AppIcon name="download" :size="13" /> CSV</a>
        <a :href="exportUrl('json')" class="btn btn-small"><AppIcon name="download" :size="13" /> JSON</a>
      </div>
    </header>

    <div v-if="verify" class="adm-banner" :class="verify.ok ? 'ok' : 'danger'" role="status">
      <AppIcon :name="verify.ok ? 'checkCircle' : 'alert'" :size="15" />
      <span v-if="verify.ok">Chain intact: {{ verify.checked }} entries verified.</span>
      <span v-else>The chain is broken at entry {{ verify.brokenAt }} ({{ verify.reason }}). The log was changed outside the application: treat it as a security incident.</span>
    </div>

    <div class="adm-toolbar">
      <input v-model="search" class="adm-input grow" type="search" placeholder="Search action, target, actor or details" aria-label="Search the log">
      <select v-model="action" class="adm-select" aria-label="Action"><option v-for="group in groups" :key="group.key" :value="group.key">{{ group.label }}</option></select>
      <label class="adm-muted" style="font-size: 12.5px">From <input v-model="from" class="adm-input" type="date"></label>
      <label class="adm-muted" style="font-size: 12.5px">To <input v-model="to" class="adm-input" type="date"></label>
      <button v-if="targetId || targetType" type="button" class="adm-chip is-active" @click="targetId = ''; targetType = ''">Target filter ✕</button>
    </div>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <div class="adm-scroll" :aria-busy="pending">
      <table class="adm-table">
        <thead><tr><th>When</th><th>Administrator</th><th>Action</th><th>Target</th><th>Address</th><th /></tr></thead>
        <tbody>
          <template v-for="entry in data?.items ?? []" :key="entry.id">
            <tr>
              <td class="nowrap">{{ adminDate(entry.at) }}</td>
              <td>{{ entry.actor.split(' <')[0] }}</td>
              <td class="adm-mono">{{ entry.action }}</td>
              <td><div class="adm-cell"><span class="main">{{ entry.target || '—' }}</span><span class="meta adm-mono">{{ entry.targetType }} {{ shortId(entry.targetId) }}</span></div></td>
              <td class="adm-mono">{{ entry.ip || '—' }}</td>
              <td class="actions"><button type="button" class="btn btn-small" :aria-expanded="open === entry.id" @click="open = open === entry.id ? null : entry.id">Details</button></td>
            </tr>
            <tr v-if="open === entry.id">
              <td colspan="6"><pre class="adm-log">{{ JSON.stringify(entry.details, null, 2) }}</pre><p class="adm-muted" style="font-size: 12px; margin-top: 6px">#{{ entry.id }} · actor {{ entry.actor }} · {{ entry.actorId }}</p></td>
            </tr>
          </template>
          <tr v-if="data && !data.items.length"><td colspan="6" class="adm-empty">No entry matches.</td></tr>
        </tbody>
      </table>
    </div>

    <AdminPager v-if="data" v-model:page="page" :page-size="data.pageSize" :total="data.total" />
  </div>
</template>
