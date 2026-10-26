<script setup lang="ts">
useHead({ title: 'Sign-ins · Administration · Deplay' })

const route = useRoute()
const view = ref<'sessions' | 'events'>('sessions')
const state = ref<'all' | 'active' | 'ended'>('all')
const search = ref('')
const q = ref('')
const user = ref(typeof route.query.user === 'string' ? route.query.user : '')
const from = ref('')
const to = ref('')
const page = ref(1)

let typing: ReturnType<typeof setTimeout> | undefined
watch(search, (value) => {
  if (typing) clearTimeout(typing)
  typing = setTimeout(() => { q.value = value.trim(); page.value = 1 }, 300)
})
watch([view, state, user, from, to], () => { page.value = 1 })

const params = computed(() => ({ state: state.value, q: q.value, user: user.value, from: from.value ? new Date(from.value).toISOString() : '', to: to.value ? new Date(`${to.value}T23:59:59`).toISOString() : '' }))
const query = computed(() => ({ ...params.value, view: view.value, page: page.value }))
const { data, pending, error } = await useFetch<any>('/api/admin/sessions', { query, key: 'admin-sessions', watch: [query] })

const exportUrl = (format: 'csv' | 'json') => `/api/admin/sessions/export?${new URLSearchParams(Object.entries({ ...params.value, format }).filter(([, value]) => value !== '').map(([key, value]) => [key, String(value)])).toString()}`

const filters = [{ key: 'all', label: 'All' }, { key: 'active', label: 'Open' }, { key: 'ended', label: 'Ended' }] as const
const tone = (row: any) => (row.status === 'active' ? (row.online ? 'ok' : 'info') : row.status === 'ended' || row.status === 'removed' ? 'muted' : row.status === 'revoked' ? 'danger' : 'warn')
const device = (row: any) => [row.browser, row.device].filter(Boolean).join(' · ') || '—'
const eventTone = (type: string) => (type === 'sign-in' ? 'ok' : type === 'sign-out' ? 'muted' : type === 'revoked' ? 'danger' : 'warn')
</script>

<template>
  <div class="adm-page">
    <AuditTabs />
    <header class="adm-head">
      <div>
        <h2>Sign-ins and sessions</h2>
        <p class="adm-sub">Every session of every account: when it started, how it ended and how long it lasted. A session is recorded the first time the platform sees it; its exact start, device and end come from Clerk.</p>
      </div>
      <div class="adm-actions">
        <a :href="exportUrl('csv')" class="btn btn-small"><AppIcon name="download" :size="13" /> CSV</a>
        <a :href="exportUrl('json')" class="btn btn-small"><AppIcon name="download" :size="13" /> JSON</a>
      </div>
    </header>

    <section v-if="data" class="adm-grid" aria-label="Key figures">
      <div class="adm-card adm-kpi"><span class="label">Open sessions</span><span class="v">{{ data.summary.open }}</span><span class="s">{{ data.summary.online }} seen in the last 5 min</span></div>
      <div class="adm-card adm-kpi"><span class="label">Sign-ins · 24 h</span><span class="v">{{ data.summary.started24h }}</span><span class="s">{{ data.summary.users24h }} account{{ data.summary.users24h === 1 ? '' : 's' }} active</span></div>
      <div class="adm-card adm-kpi"><span class="label">Typical session</span><span class="v">{{ adminSpan(data.summary.medianDurationMs) }}</span><span class="s">median, last 30 days</span></div>
      <div class="adm-card adm-kpi"><span class="label">Average session</span><span class="v">{{ adminSpan(data.summary.avgDurationMs) }}</span><span class="s">{{ data.summary.sampled }} ended in 30 days</span></div>
    </section>

    <div class="adm-toolbar">
      <div class="seg" role="group" aria-label="View">
        <button type="button" :class="{ on: view === 'sessions' }" :aria-pressed="view === 'sessions'" @click="view = 'sessions'">Sessions</button>
        <button type="button" :class="{ on: view === 'events' }" :aria-pressed="view === 'events'" @click="view = 'events'">Events</button>
      </div>
      <button v-for="item in filters" :key="item.key" type="button" class="adm-chip" :class="{ 'is-active': state === item.key }" :aria-pressed="state === item.key" @click="state = item.key">{{ item.label }}</button>
      <input v-model="search" class="adm-input grow" type="search" placeholder="Search a name, e-mail, address, browser or place" aria-label="Search sessions">
      <label class="adm-muted" style="font-size: 12.5px">From <input v-model="from" class="adm-input" type="date"></label>
      <label class="adm-muted" style="font-size: 12.5px">To <input v-model="to" class="adm-input" type="date"></label>
      <button v-if="user" type="button" class="adm-chip is-active" @click="user = ''">One account ✕</button>
    </div>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <div class="adm-scroll" :aria-busy="pending">
      <table v-if="view === 'sessions'" class="adm-table">
        <thead><tr><th>Account</th><th>Signed in</th><th>End</th><th>Duration</th><th>Address</th><th>Device</th></tr></thead>
        <tbody>
          <tr v-for="row in data?.items ?? []" :key="row.id">
            <td><div class="adm-cell"><NuxtLink v-if="row.user" :to="`/admin/users/${row.userId}`" class="main adm-link">{{ row.user.name }}</NuxtLink><span v-else class="main adm-muted">Deleted account</span><span class="meta">{{ row.user?.email ?? row.userId }}</span></div></td>
            <td class="nowrap">{{ adminDate(row.startedAt) }}</td>
            <td><div class="adm-cell"><span><AdminPill :tone="tone(row)" :label="row.status === 'active' ? (row.online ? 'Online' : 'Open') : row.reason" /></span><span class="meta">{{ row.endedAt ? adminDate(row.endedAt) : `last seen ${adminAgo(row.lastSeenAt)}` }}</span></div></td>
            <td class="nowrap">{{ adminSpan(row.durationMs) }}<span v-if="row.status === 'active'" class="adm-muted"> so far</span></td>
            <td><div class="adm-cell"><span class="adm-mono">{{ row.ip || '—' }}</span><span v-if="row.place" class="meta">{{ row.place }}</span></div></td>
            <td>{{ device(row) }}</td>
          </tr>
          <tr v-if="data && !data.items.length"><td colspan="6" class="adm-empty">No session matches. Sessions appear here from the first request each user makes.</td></tr>
        </tbody>
      </table>

      <table v-else class="adm-table">
        <thead><tr><th>When</th><th>Event</th><th>Account</th><th>Session length</th><th>Address</th><th>Device</th></tr></thead>
        <tbody>
          <tr v-for="row in data?.items ?? []" :key="row.key">
            <td class="nowrap">{{ adminDate(row.at) }}</td>
            <td><AdminPill :tone="eventTone(row.type)" :label="row.label" /></td>
            <td><div class="adm-cell"><NuxtLink v-if="row.user" :to="`/admin/users/${row.userId}`" class="main adm-link">{{ row.user.name }}</NuxtLink><span v-else class="main adm-muted">Deleted account</span><span class="meta">{{ row.user?.email ?? row.userId }}</span></div></td>
            <td class="nowrap">{{ row.type === 'sign-in' ? '—' : adminSpan(row.durationMs) }}</td>
            <td><div class="adm-cell"><span class="adm-mono">{{ row.ip || '—' }}</span><span v-if="row.place" class="meta">{{ row.place }}</span></div></td>
            <td>{{ device(row) }}</td>
          </tr>
          <tr v-if="data && !data.items.length"><td colspan="6" class="adm-empty">No event matches.</td></tr>
        </tbody>
      </table>
    </div>

    <AdminPager v-if="data" v-model:page="page" :page-size="data.pageSize" :total="data.total" />

    <p class="adm-muted" style="font-size: 12px">
      Limits: failed sign-in attempts are not recorded here (Clerk keeps them in its own dashboard). A sign-out is read from Clerk, so it can show a few minutes late but with its real time. The length of a session is the time from sign-in to sign-out, idle time included. Records are kept for a year.
    </p>
  </div>
</template>

<style scoped>
.seg { display: inline-flex; padding: 3px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg); }
.seg button { height: 28px; padding: 0 12px; border: 0; border-radius: 4px; background: transparent; color: var(--muted); font: inherit; font-size: 12.5px; cursor: pointer; }
.seg button.on { background: var(--card-hover); color: var(--text); box-shadow: inset 0 0 0 1px var(--border-strong); }
</style>
