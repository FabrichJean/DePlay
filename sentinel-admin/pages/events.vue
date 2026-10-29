<script setup lang="ts">
useHead({ title: 'Threats · Sentinel' })

const severity = ref('all')
const status = ref('active')
const source = ref('all')
const search = ref('')
const page = ref(1)
const query = computed(() => ({ severity: severity.value, status: status.value, source: source.value, q: search.value, page: page.value }))

const { data, refresh, pending } = await useFetch<any>('/api/events', { key: 'events', query })
const { run, busy } = useAction()

let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => { if (!document.hidden) refresh() }, 20_000) })
onBeforeUnmount(() => clearInterval(timer))
watch([severity, status, source, search], () => { page.value = 1 })

const TONE: Record<string, string> = { critical: 'danger', high: 'danger', medium: 'warn', low: 'info', info: 'muted' }
const STATUS_LABEL: Record<string, string> = { open: 'Open', acknowledged: 'Seen', resolved: 'Resolved', ignored: 'Ignored' }
const SOURCE_LABEL: Record<string, string> = { host: 'Server', web: 'Web traffic', app: 'Application', content: 'Published content', container: 'Container', honeypot: 'Honeypot' }

const expanded = ref<Record<string, boolean>>({})
const toggle = (id: string) => { expanded.value = { ...expanded.value, [id]: !expanded.value[id] } }

async function setStatus(item: any, to: string) {
  if (await run(`/api/events/${item.id}`, { method: 'PATCH', body: { status: to } })) await refresh()
}

const confirmIgnore = ref<any>(null)
async function confirmIgnoreNow() {
  const item = confirmIgnore.value
  confirmIgnore.value = null
  await setStatus(item, 'ignored')
}

async function markAllSeen() {
  const ids = (data.value?.items ?? []).filter((item: any) => item.status === 'open').map((item: any) => item.id)
  if (!ids.length) return
  if (await run('/api/events/bulk', { method: 'POST', body: { ids, status: 'acknowledged' } })) await refresh()
}

const copied = ref('')
async function copy(text: string, key: string) {
  try { await navigator.clipboard.writeText(text) } catch { return }
  copied.value = key
  setTimeout(() => { if (copied.value === key) copied.value = '' }, 1500)
}
const isIp = (value: string) => /^[0-9a-f:.]+$/i.test(value) && /[.:]/.test(value)
const peak = computed(() => Math.max(1, ...(data.value?.hours ?? []).map((h: any) => h.critical + h.high + h.medium + h.low)))
const hourLabel = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <div v-if="data">
    <header style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:16px;">
      <div>
        <h2>Threats</h2>
        <p class="sub">Everything that looks like an intrusion or abuse across the whole server: SSH and web attacks, file changes, suspicious processes, malicious published content, and the honeypot. Detection only, nothing is blocked here.</p>
      </div>
      <button type="button" class="btn" :disabled="pending" @click="refresh()">Refresh</button>
    </header>

    <section class="grid kpis" style="margin-bottom:16px;">
      <div class="card kpi"><span class="label">Critical</span><span class="v" :style="{ color: data.counts.critical ? 'var(--danger)' : '' }">{{ data.counts.critical }}</span></div>
      <div class="card kpi"><span class="label">High</span><span class="v" :style="{ color: data.counts.high ? 'var(--danger)' : '' }">{{ data.counts.high }}</span></div>
      <div class="card kpi"><span class="label">Medium</span><span class="v" :style="{ color: data.counts.medium ? 'var(--warn)' : '' }">{{ data.counts.medium }}</span></div>
      <div class="card kpi"><span class="label">Low</span><span class="v">{{ data.counts.low }}</span></div>
      <div class="card kpi"><span class="label">Info</span><span class="v">{{ data.counts.info }}</span></div>
    </section>

    <section class="card" style="margin-bottom:16px;">
      <h3>Last 24 hours</h3>
      <div style="display:grid;grid-template-columns:repeat(24,1fr);align-items:end;gap:4px;height:80px;">
        <div v-for="hour in data.hours" :key="hour.hour" style="display:flex;flex-direction:column-reverse;height:100%;border-bottom:1px solid var(--border);" :title="`${hourLabel(hour.hour)}: ${hour.critical + hour.high} serious, ${hour.medium} medium, ${hour.low} low`">
          <i :style="{ display: 'block', background: 'var(--danger)', height: `${((hour.critical + hour.high) / peak) * 100}%` }" />
          <i :style="{ display: 'block', background: 'var(--warn)', height: `${(hour.medium / peak) * 100}%` }" />
          <i :style="{ display: 'block', background: '#3b82f6', height: `${(hour.low / peak) * 100}%` }" />
        </div>
      </div>
    </section>

    <section v-if="data.top.length" class="card" style="margin-bottom:16px;">
      <h3>Most active addresses (24 h)</h3>
      <table class="table">
        <thead><tr><th>Address</th><th>Worst</th><th>What</th><th>Events</th><th /></tr></thead>
        <tbody>
          <tr v-for="row in data.top" :key="row.subject">
            <td class="mono">{{ row.subject }}</td>
            <td><Pill :tone="TONE[row.worst]" :label="row.worst" /></td>
            <td class="muted-text">{{ row.kinds.join(', ') }}</td>
            <td>{{ row.events }}</td>
            <td><button type="button" class="btn" style="padding:3px 8px;" @click="copy(`ufw insert 1 deny from ${row.subject}`, row.subject)">{{ copied === row.subject ? 'Copied' : 'Copy block command' }}</button></td>
          </tr>
        </tbody>
      </table>
    </section>

    <section class="card" style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-bottom:16px;">
      <label style="font-size:12px;color:var(--muted);">Severity<br><select v-model="severity" class="select"><option value="all">All</option><option value="serious">Critical and high</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label>
      <label style="font-size:12px;color:var(--muted);">State<br><select v-model="status" class="select"><option value="active">Open or seen</option><option value="open">Open</option><option value="acknowledged">Seen</option><option value="resolved">Resolved</option><option value="ignored">Ignored</option><option value="all">All</option></select></label>
      <label style="font-size:12px;color:var(--muted);">Source<br><select v-model="source" class="select"><option value="all">All</option><option value="host">Server</option><option value="web">Web traffic</option><option value="app">Application</option><option value="content">Published content</option><option value="honeypot">Honeypot</option></select></label>
      <label style="font-size:12px;color:var(--muted);flex:1;min-width:200px;">Search<br><input v-model="search" class="input" style="width:100%;" placeholder="Address, kind…" maxlength="100"></label>
      <button type="button" class="btn" :disabled="busy" @click="markAllSeen">Mark open ones as seen</button>
    </section>

    <ul style="list-style:none;margin:0 0 16px;padding:0;display:flex;flex-direction:column;gap:8px;">
      <li v-for="item in data.items" :key="item.id" class="card" :style="{ padding: 0, opacity: (item.status === 'resolved' || item.status === 'ignored') ? 0.6 : 1 }">
        <div style="display:flex;align-items:flex-start;gap:12px;padding:12px 16px;cursor:pointer;" @click="toggle(item.id)">
          <Pill :tone="TONE[item.severity]" :label="item.severity" />
          <div style="flex:1;min-width:0;">
            <p style="font-weight:600;font-size:13.5px;margin:0;overflow-wrap:anywhere;">{{ item.title }}</p>
            <p class="muted-text" style="font-size:12px;margin:2px 0 0;overflow-wrap:anywhere;">{{ SOURCE_LABEL[item.source] ?? item.source }} · <span class="mono">{{ item.kind }}</span><template v-if="item.count > 1"> · ×{{ item.count }}</template> · {{ ago(item.lastSeenAt) }}<template v-if="item.status !== 'open'"> · {{ STATUS_LABEL[item.status] }}{{ item.handledBy ? ` by ${item.handledBy}` : '' }}</template></p>
          </div>
        </div>
        <div v-if="expanded[item.id]" style="padding:0 16px 14px;border-top:1px solid var(--border);padding-top:12px;font-size:13px;">
          <p>{{ item.detail }}</p>
          <dl style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px 18px;margin:10px 0;">
            <div v-if="item.subject"><dt style="font-size:11px;color:var(--subtle);text-transform:uppercase;">Subject</dt><dd class="mono" style="margin:2px 0 0;">{{ item.subject }}</dd></div>
            <div><dt style="font-size:11px;color:var(--subtle);text-transform:uppercase;">First seen</dt><dd style="margin:2px 0 0;">{{ fmtDate(item.firstSeenAt) }}</dd></div>
            <div><dt style="font-size:11px;color:var(--subtle);text-transform:uppercase;">Last seen</dt><dd style="margin:2px 0 0;">{{ fmtDate(item.lastSeenAt) }}</dd></div>
            <div v-if="item.data?.sessionId"><dt style="font-size:11px;color:var(--subtle);text-transform:uppercase;">Honeypot session</dt><dd style="margin:2px 0 0;"><NuxtLink class="adm-link" :to="`/honeypot?q=${item.data.ip}`">Open in Honeypot</NuxtLink></dd></div>
            <div v-if="item.data?.paths?.length"><dt style="font-size:11px;color:var(--subtle);text-transform:uppercase;">Paths</dt><dd class="mono" style="margin:2px 0 0;">{{ item.data.paths.slice(0, 6).join(', ') }}</dd></div>
            <div v-if="item.data?.users?.length"><dt style="font-size:11px;color:var(--subtle);text-transform:uppercase;">Accounts tried</dt><dd class="mono" style="margin:2px 0 0;">{{ item.data.users.slice(0, 10).join(', ') }}</dd></div>
            <div v-if="item.note"><dt style="font-size:11px;color:var(--subtle);text-transform:uppercase;">Note</dt><dd style="margin:2px 0 0;">{{ item.note }}</dd></div>
          </dl>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button v-if="item.status === 'open'" type="button" class="btn" :disabled="busy" @click="setStatus(item, 'acknowledged')">Mark as seen</button>
            <button v-if="item.status === 'open' || item.status === 'acknowledged'" type="button" class="btn" :disabled="busy" @click="setStatus(item, 'resolved')">Resolved</button>
            <button v-if="item.status === 'open' || item.status === 'acknowledged'" type="button" class="btn" :disabled="busy" @click="confirmIgnore = item">Ignore this kind for this subject</button>
            <button v-if="item.status !== 'open'" type="button" class="btn" :disabled="busy" @click="setStatus(item, 'open')">Reopen</button>
            <button v-if="isIp(item.subject)" type="button" class="btn" @click="copy(`ufw insert 1 deny from ${item.subject}`, item.id)">{{ copied === item.id ? 'Copied' : 'Copy block command' }}</button>
          </div>
        </div>
      </li>
      <li v-if="!data.items.length" class="card muted-text" style="text-align:center;padding:22px;">Nothing here. {{ status === 'active' && severity === 'all' ? 'No open detection: good.' : 'Try other filters.' }}</li>
    </ul>

    <div v-if="data.total > data.pageSize" style="display:flex;justify-content:center;gap:10px;align-items:center;margin-bottom:20px;">
      <button type="button" class="btn" :disabled="page <= 1" @click="page--">Previous</button>
      <span class="muted-text" style="font-size:12.5px;">Page {{ page }} / {{ Math.ceil(data.total / data.pageSize) }} · {{ data.total }} total</span>
      <button type="button" class="btn" :disabled="page >= Math.ceil(data.total / data.pageSize)" @click="page++">Next</button>
    </div>

    <div v-if="confirmIgnore" class="card" style="position:fixed;inset:0;margin:auto;max-width:420px;max-height:200px;z-index:20;">
      <h3>Ignore this kind of detection?</h3>
      <p class="muted-text" style="font-size:13px;">“{{ confirmIgnore.kind }}” for “{{ confirmIgnore.subject || 'any subject' }}” will be recorded as ignored from now on.</p>
      <div style="display:flex;gap:8px;justify-content:flex-end;">
        <button type="button" class="btn" @click="confirmIgnore = null">Cancel</button>
        <button type="button" class="btn primary" :disabled="busy" @click="confirmIgnoreNow">Ignore</button>
      </div>
    </div>
    <div v-if="confirmIgnore" style="position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:19;" @click="confirmIgnore = null" />
  </div>
</template>
