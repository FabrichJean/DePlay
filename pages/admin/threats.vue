<script setup lang="ts">
useHead({ title: 'Threats · Administration · Deplay' })

// Détections de sécurité : ce que la sentinelle du serveur, l'application et l'analyse du contenu publié ont repéré.
const severity = ref('all')
const status = ref('active')
const source = ref('all')
const search = ref('')
const page = ref(1)
const query = computed(() => ({ severity: severity.value, status: status.value, source: source.value, q: search.value, page: page.value }))

const { data, refresh, pending, error } = await useFetch<any>('/api/admin/threats', { key: 'admin-threats', query })
const { run, busy } = useAdminAction()

// L'écran se rafraîchit seul : une détection grave ne doit pas attendre qu'on recharge la page
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => { if (!document.hidden) refresh() }, 20_000) })
onBeforeUnmount(() => clearInterval(timer))
watch([severity, status, source, search], () => { page.value = 1 })

const TONE: Record<string, string> = { critical: 'danger', high: 'danger', medium: 'warn', low: 'info', info: 'muted' }
const STATUS_LABEL: Record<string, string> = { open: 'Open', acknowledged: 'Seen', resolved: 'Resolved', ignored: 'Ignored' }
const SOURCE_LABEL: Record<string, string> = { host: 'Server', web: 'Web traffic', app: 'Application', content: 'Published content', container: 'Container' }

const expanded = ref<Record<string, boolean>>({})
const toggle = (id: string) => { expanded.value = { ...expanded.value, [id]: !expanded.value[id] } }

async function setStatus(item: any, to: string) {
  const result = await run(`/api/admin/threats/${item.id}`, { method: 'PATCH', body: { status: to }, success: to === 'ignored' ? 'Ignored: this kind of detection will no longer be reported for this subject.' : 'Updated.' })
  if (result) await refresh()
}

const confirmIgnore = ref<any>(null)

async function markAllSeen() {
  const ids = (data.value?.items ?? []).filter((item: any) => item.status === 'open').map((item: any) => item.id)
  if (!ids.length) return
  const result = await run('/api/admin/threats/bulk', { body: { ids, status: 'acknowledged' }, success: `${ids.length} marked as seen.` })
  if (result) await refresh()
}

async function scanNow() {
  const result = await run('/api/admin/threats/scan', { body: {}, success: 'Scan requested: the worker analyses every published site within a minute.' })
  if (result) setTimeout(() => refresh(), 15_000)
}

const copied = ref('')
async function copy(text: string, key: string) {
  try { await navigator.clipboard.writeText(text) } catch { return }
  copied.value = key
  setTimeout(() => { if (copied.value === key) copied.value = '' }, 1500)
}
const isIp = (value: string) => /^[0-9a-f:.]+$/i.test(value) && /[.:]/.test(value)

const peak = computed(() => Math.max(1, ...(data.value?.hours ?? []).map((hour: any) => hour.critical + hour.high + hour.medium + hour.low)))
const hourLabel = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

const posture = computed(() => {
  const order: Record<string, number> = { fail: 0, warn: 1, info: 2, ok: 3 }
  return [...(data.value?.posture?.checks ?? [])].sort((a: any, b: any) => order[a.status] - order[b.status])
})
const postureTone = (state: string) => (state === 'ok' ? 'ok' : state === 'warn' ? 'warn' : state === 'fail' ? 'danger' : 'muted')
const showPosture = ref(false)

const serious = computed(() => (data.value?.counts.critical ?? 0) + (data.value?.counts.high ?? 0))
</script>

<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h2>Threats</h2>
        <p class="adm-sub">What looks like an intrusion or an abuse: SSH and web attacks, changes to sensitive files, suspicious programs, and published sites that look malicious. Detection only: nothing is blocked automatically.</p>
      </div>
      <div class="adm-actions">
        <button type="button" class="btn btn-small" :disabled="busy" @click="scanNow"><AppIcon name="search" :size="13" /> Scan published sites</button>
        <button type="button" class="btn btn-small" :disabled="pending" @click="refresh()"><AppIcon name="refresh" :size="13" /> Refresh</button>
      </div>
    </header>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <template v-if="data">
      <div v-if="!data.sentinel.installed" class="adm-banner warn" role="status"><div>The server sentinel is not installed here (development machine, or <span class="mono">deploy/update.sh</span> was not run). Only application and content detections are available.</div></div>
      <div v-else-if="!data.sentinel.alive" class="adm-banner danger" role="alert"><div>The server sentinel is not reporting{{ data.sentinel.lastSeen ? ` (last heartbeat ${adminAgo(data.sentinel.lastSeen)})` : '' }}. The server is not monitored until it runs again: <span class="mono">systemctl status deplay-sentinel</span>.</div></div>
      <div v-if="!data.alerts.any" class="adm-banner warn" role="status"><div>No alert channel is set: serious detections only appear on this page. Set <span class="mono">DEPLAY_ALERT_EMAIL</span> (the address that receives them; the mail server must be set too) or <span class="mono">DEPLAY_ALERT_WEBHOOK</span> in the server's .env, then run update.sh, to be told immediately.</div></div>
      <div v-if="data.sentinel.failing?.length" class="adm-banner warn" role="status">Some sentinel checks are failing: {{ data.sentinel.failing.join(' · ') }}</div>

      <section class="adm-grid kpis">
        <div class="adm-card adm-kpi"><span class="label">Critical</span><span class="v" :style="{ color: data.counts.critical ? 'var(--danger)' : '' }">{{ data.counts.critical }}</span></div>
        <div class="adm-card adm-kpi"><span class="label">High</span><span class="v" :style="{ color: data.counts.high ? 'var(--danger)' : '' }">{{ data.counts.high }}</span></div>
        <div class="adm-card adm-kpi"><span class="label">Medium</span><span class="v" :style="{ color: data.counts.medium ? 'var(--warn)' : '' }">{{ data.counts.medium }}</span></div>
        <div class="adm-card adm-kpi"><span class="label">Low</span><span class="v">{{ data.counts.low }}</span></div>
        <div class="adm-card adm-kpi"><span class="label">Sentinel</span><span class="v" :style="{ color: data.sentinel.alive ? 'var(--ok)' : 'var(--danger)', fontSize: '18px' }">{{ data.sentinel.alive ? 'Running' : data.sentinel.installed ? 'Silent' : 'Absent' }}</span><span class="sub">{{ data.sentinel.lastSeen ? `seen ${adminAgo(data.sentinel.lastSeen)}` : '' }}</span></div>
      </section>

      <section class="adm-card chart" aria-label="Detections in the last 24 hours">
        <div class="chart-head"><h3>Last 24 hours</h3><span class="adm-muted">{{ serious ? `${serious} serious detection${serious > 1 ? 's' : ''} open` : 'No serious detection open' }}</span></div>
        <div class="bars" role="img" aria-label="Detections per hour">
          <div v-for="hour in data.hours" :key="hour.hour" class="bar" :title="`${hourLabel(hour.hour)}: ${hour.critical + hour.high} serious, ${hour.medium} medium, ${hour.low} low`">
            <i class="seg critical" :style="{ height: `${((hour.critical + hour.high) / peak) * 100}%` }" />
            <i class="seg medium" :style="{ height: `${(hour.medium / peak) * 100}%` }" />
            <i class="seg low" :style="{ height: `${(hour.low / peak) * 100}%` }" />
          </div>
        </div>
        <div class="axis"><span>{{ hourLabel(data.hours[0].hour) }}</span><span>now</span></div>
      </section>

      <section v-if="data.top.length" class="adm-card">
        <h3>Most active addresses (24 h)</h3>
        <table class="adm-table">
          <thead><tr><th>Address</th><th>Worst</th><th>What</th><th>Events</th><th /></tr></thead>
          <tbody>
            <tr v-for="row in data.top" :key="row.subject">
              <td class="mono">{{ row.subject }}</td>
              <td><AdminPill :tone="TONE[row.worst]" :label="row.worst" /></td>
              <td class="adm-muted">{{ row.kinds.join(', ') }}</td>
              <td class="nowrap">{{ row.events }}</td>
              <td class="nowrap"><button type="button" class="link" :title="`Run on the server to block it: ufw insert 1 deny from ${row.subject}`" @click="copy(`ufw insert 1 deny from ${row.subject}`, row.subject)">{{ copied === row.subject ? 'Copied' : 'Copy block command' }}</button></td>
            </tr>
          </tbody>
        </table>
        <p class="adm-muted small">Nothing is blocked for you. The command is only copied: review it, then run it on the server if you agree.</p>
      </section>

      <section class="adm-card filters">
        <div class="adm-field"><label for="t-sev">Severity</label>
          <select id="t-sev" v-model="severity" class="adm-select"><option value="all">All</option><option value="serious">Critical and high</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></div>
        <div class="adm-field"><label for="t-st">State</label>
          <select id="t-st" v-model="status" class="adm-select"><option value="active">Open or seen</option><option value="open">Open</option><option value="acknowledged">Seen</option><option value="resolved">Resolved</option><option value="ignored">Ignored</option><option value="all">All</option></select></div>
        <div class="adm-field"><label for="t-src">Source</label>
          <select id="t-src" v-model="source" class="adm-select"><option value="all">All</option><option value="host">Server</option><option value="web">Web traffic</option><option value="app">Application</option><option value="content">Published content</option></select></div>
        <div class="adm-field grow"><label for="t-q">Search</label><input id="t-q" v-model="search" class="adm-input" placeholder="Address, project, file, kind…" maxlength="100"></div>
        <button type="button" class="btn btn-small" :disabled="busy" @click="markAllSeen">Mark open ones as seen</button>
      </section>

      <ul class="events">
        <li v-for="item in data.items" :key="item.id" class="adm-card event" :class="{ muted: item.status === 'resolved' || item.status === 'ignored' }">
          <div class="row" @click="toggle(item.id)">
            <AdminPill :tone="TONE[item.severity]" :label="item.severity" />
            <div class="main">
              <p class="title">{{ item.title }}</p>
              <p class="adm-muted meta">{{ SOURCE_LABEL[item.source] ?? item.source }} · <span class="mono">{{ item.kind }}</span><template v-if="item.count > 1"> · ×{{ item.count }}</template> · {{ adminAgo(item.lastSeenAt) }}<template v-if="item.status !== 'open'"> · {{ STATUS_LABEL[item.status] }}{{ item.handledBy ? ` by ${item.handledBy.replace(/ <.*$/, '')}` : '' }}</template><template v-if="item.severity === 'critical' || item.severity === 'high'"> · {{ item.notified ? 'you were alerted' : 'not alerted' }}</template></p>
            </div>
            <span class="chev" :class="{ open: expanded[item.id] }"><AppIcon name="chevronRight" :size="14" /></span>
          </div>
          <div v-if="expanded[item.id]" class="detail">
            <p>{{ item.detail }}</p>
            <dl class="facts">
              <div v-if="item.subject"><dt>Subject</dt><dd class="mono">{{ item.subject }}</dd></div>
              <div><dt>First seen</dt><dd>{{ adminDate(item.firstSeenAt) }}</dd></div>
              <div><dt>Last seen</dt><dd>{{ adminDate(item.lastSeenAt) }}</dd></div>
              <div v-if="item.data?.project"><dt>Project</dt><dd><NuxtLink v-if="item.data.projectId" :to="`/admin/projects/${item.data.projectId}`" class="adm-link">{{ item.data.project }}</NuxtLink></dd></div>
              <div v-if="item.data?.owner"><dt>Owner</dt><dd><NuxtLink :to="`/admin/users/${item.data.owner}`" class="adm-link mono">{{ item.data.owner }}</NuxtLink></dd></div>
              <div v-if="item.data?.files?.length"><dt>Files</dt><dd class="mono">{{ item.data.files.join(', ') }}</dd></div>
              <div v-if="item.data?.cmdline"><dt>Command</dt><dd class="mono">{{ item.data.cmdline }}</dd></div>
              <div v-if="item.data?.paths?.length"><dt>Paths</dt><dd class="mono">{{ item.data.paths.slice(0, 6).join(', ') }}</dd></div>
              <div v-if="item.data?.users?.length"><dt>Accounts tried</dt><dd class="mono">{{ item.data.users.slice(0, 10).join(', ') }}</dd></div>
              <div v-if="item.note"><dt>Note</dt><dd>{{ item.note }}</dd></div>
            </dl>
            <div class="adm-actions">
              <button v-if="item.status === 'open'" type="button" class="btn btn-small" :disabled="busy" @click="setStatus(item, 'acknowledged')">Mark as seen</button>
              <button v-if="item.status === 'open' || item.status === 'acknowledged'" type="button" class="btn btn-small" :disabled="busy" @click="setStatus(item, 'resolved')">Resolved</button>
              <button v-if="item.status === 'open' || item.status === 'acknowledged'" type="button" class="btn btn-small" :disabled="busy" @click="confirmIgnore = item">Ignore this kind for this subject</button>
              <button v-if="item.status === 'resolved' || item.status === 'ignored' || item.status === 'acknowledged'" type="button" class="btn btn-small" :disabled="busy" @click="setStatus(item, 'open')">Reopen</button>
              <button v-if="isIp(item.subject)" type="button" class="btn btn-small" @click="copy(`ufw insert 1 deny from ${item.subject}`, item.id)">{{ copied === item.id ? 'Copied' : 'Copy block command' }}</button>
              <NuxtLink v-if="item.data?.projectId" :to="`/admin/projects/${item.data.projectId}`" class="btn btn-small">Open the project</NuxtLink>
              <NuxtLink v-if="item.kind.startsWith('account.')" :to="`/admin/users/${item.subject}`" class="btn btn-small">Open the account</NuxtLink>
            </div>
          </div>
        </li>
        <li v-if="!data.items.length" class="adm-card empty">Nothing here. {{ status === 'active' && severity === 'all' ? 'No open detection: good.' : 'Try other filters.' }}</li>
      </ul>
      <AdminPager :page="data.page" :page-size="data.pageSize" :total="data.total" @update:page="page = $event" />

      <section v-if="data.posture" class="adm-card">
        <button type="button" class="posture-toggle" :aria-expanded="showPosture" @click="showPosture = !showPosture">
          <AppIcon name="chevronRight" :size="13" :class="{ open: showPosture }" />
          Server hardening <span class="adm-muted">· {{ data.posture.failing }} problem{{ data.posture.failing === 1 ? '' : 's' }}, {{ data.posture.warnings }} warning{{ data.posture.warnings === 1 ? '' : 's' }} · checked {{ adminAgo(data.posture.at) }}</span>
        </button>
        <ul v-if="showPosture" class="posture">
          <li v-for="check in posture" :key="check.id">
            <AdminPill :tone="postureTone(check.status)" :label="check.status === 'ok' ? 'OK' : check.status === 'fail' ? 'Problem' : check.status === 'warn' ? 'Warning' : 'Note'" />
            <div><p class="title">{{ check.title }}</p><p class="adm-muted small">{{ check.detail }}<template v-if="check.fix && check.status !== 'ok'"> <span class="mono">{{ check.fix }}</span></template></p></div>
          </li>
        </ul>
      </section>
    </template>

    <ConfirmDialog
      :open="!!confirmIgnore"
      title="Ignore this kind of detection?"
      :message="confirmIgnore ? `“${confirmIgnore.kind}” for “${confirmIgnore.subject || 'any subject'}” will be recorded as ignored from now on and will never alert you again. Only do this if it is expected.` : ''"
      confirm-label="Ignore"
      :busy="busy"
      @confirm="setStatus(confirmIgnore, 'ignored').then(() => (confirmIgnore = null))"
      @cancel="confirmIgnore = null"
    />
  </div>
</template>

<style scoped>
.kpis {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}

@media (max-width: 900px) {
  .kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.chart h3,
section.adm-card > h3 {
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 8px;
}

.chart-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
}

.bars {
  display: grid;
  grid-template-columns: repeat(24, 1fr);
  align-items: end;
  gap: 4px;
  height: 90px;
  margin-top: 10px;
}

.bar {
  display: flex;
  flex-direction: column-reverse;
  justify-content: flex-start;
  height: 100%;
  border-bottom: 1px solid var(--border);
}

.seg {
  display: block;
  width: 100%;
  min-height: 0;
}

.seg.critical {
  background: var(--danger);
}

.seg.medium {
  background: var(--warn);
}

.seg.low {
  background: #3b82f6;
}

.axis {
  display: flex;
  justify-content: space-between;
  margin-top: 4px;
  font-size: 11px;
  color: var(--subtle);
  font-family: var(--font-mono);
}

.small {
  font-size: 12px;
  margin-top: 6px;
}

.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--primary);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}

.link:hover {
  text-decoration: underline;
}

.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px;
}

.filters .grow {
  flex: 1 1 200px;
}

.events {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.event {
  padding: 0;
}

.event.muted {
  opacity: 0.65;
}

.row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 16px;
  cursor: pointer;
}

.main {
  flex: 1;
  min-width: 0;
}

.title {
  font-weight: 600;
  font-size: 13.5px;
  overflow-wrap: anywhere;
}

.meta {
  margin-top: 2px;
  font-size: 12px;
  overflow-wrap: anywhere;
}

.chev {
  color: var(--subtle);
  transition: transform 0.15s;
  margin-top: 2px;
}

.chev.open {
  transform: rotate(90deg);
}

.detail {
  padding: 0 16px 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 13px;
  line-height: 1.55;
  border-top: 1px solid var(--border);
  padding-top: 12px;
}

.facts {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 8px 18px;
  margin: 0;
}

.facts dt {
  font-size: 11px;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--subtle);
}

.facts dd {
  margin: 2px 0 0;
  overflow-wrap: anywhere;
}

.empty {
  padding: 22px;
  text-align: center;
  color: var(--muted);
}

.posture-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--text);
  font: inherit;
  font-weight: 600;
  font-size: 14px;
  cursor: pointer;
}

.posture-toggle svg {
  transition: transform 0.15s;
}

.posture-toggle svg.open {
  transform: rotate(90deg);
}

.posture {
  list-style: none;
  margin: 12px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.posture li {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}

.posture .title {
  font-size: 13px;
}
</style>
