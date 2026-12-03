<script setup lang="ts">
import { formatBytes, postWithProgress, type UploadProgress } from '~/utils/upload-with-progress'

// Application Android : versions déposées (l'APK proposé sur le site public), règles des liens de téléchargement, suivi de chaque lien.
useHead({ title: 'Android app · Administration · Deplay' })

const route = useRoute()
const { data, refresh, error } = await useFetch<any>('/api/admin/app', { key: 'admin-app' })
const { run, busy } = useAdminAction()
const { ok, fail } = useToasts()

// ───────── règles ─────────
const rules = reactive({ enabled: true, requireAccount: false, linkMinutes: 10, maxDownloadsPerLink: 3, linksPerIpPerHour: 20 })
watch(data, (value) => { if (value) Object.assign(rules, value.settings) }, { immediate: true })
async function saveRules() {
  const done = await run('/api/admin/app/settings', {
    method: 'PUT',
    body: { ...rules, linkMinutes: Number(rules.linkMinutes), maxDownloadsPerLink: Number(rules.maxDownloadsPerLink), linksPerIpPerHour: Number(rules.linksPerIpPerHour) },
    success: rules.enabled ? 'Download rules saved.' : 'The download is turned off.',
  })
  if (done) await refresh()
}

// ───────── chiffres ─────────
const windows = [{ key: 'day', label: '24 hours' }, { key: 'week', label: '7 days' }, { key: 'month', label: '30 days' }]
const windowKey = ref('week')
const stats = computed(() => data.value?.stats?.[windowKey.value] ?? { links: 0, downloads: 0, completed: 0, sessions: 0, accounts: 0 })

// ───────── versions ─────────
const fileInput = ref<HTMLInputElement | null>(null)
const upload = reactive({ file: null as File | null, versionName: '', versionCode: '', notes: '', publish: true })
const uploading = ref(false)
const uploadProgress = ref<UploadProgress | null>(null)
const uploadStateLabel = computed(() => {
  if (!uploadProgress.value) return ''
  return uploadProgress.value.phase === 'sending' ? 'Uploading APK…' : 'Processing APK…'
})
function pick(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0] ?? null
  upload.file = file
  // deplay-1.0.0.apk → 1.0.0
  const guess = file?.name.match(/(\d+(?:\.\d+)+[0-9A-Za-z.+-]*?)\.apk$/i)?.[1]
  if (guess && !upload.versionName) upload.versionName = guess
}
async function submitUpload() {
  if (!upload.file || uploading.value) return
  uploading.value = true
  uploadProgress.value = { phase: 'sending', loaded: 0, total: upload.file.size || 1, percent: 0 }
  try {
    const form = new FormData()
    form.append('versionName', upload.versionName)
    form.append('versionCode', upload.versionCode)
    form.append('notes', upload.notes)
    form.append('publish', upload.publish ? '1' : '0')
    form.append('file', upload.file)
    await postWithProgress('/api/admin/app/releases', form, (progress) => {
      uploadProgress.value = progress
    })
    ok(upload.publish ? `Version ${upload.versionName} uploaded and published.` : `Version ${upload.versionName} uploaded (not published).`)
    Object.assign(upload, { file: null, versionName: '', versionCode: '', notes: '' })
    if (fileInput.value) fileInput.value.value = ''
    uploadProgress.value = null
    await refresh()
    await refreshLinks()
  } catch (problem) {
    fail(errorText(problem))
  } finally {
    uploading.value = false
    uploadProgress.value = null
  }
}

async function setPublished(release: { id: string, versionName: string }, published: boolean) {
  const done = await run(`/api/admin/app/releases/${release.id}`, { method: 'PUT', body: { published }, success: published ? `Version ${release.versionName} is now the one offered on the site.` : `Version ${release.versionName} is no longer offered.` })
  if (done) { await refresh(); await refreshLinks() }
}

const removing = ref<{ id: string, versionName: string } | null>(null)
async function removeRelease(payload: { confirm: string }) {
  if (!removing.value) return
  const done = await run(`/api/admin/app/releases/${removing.value.id}`, { method: 'DELETE', body: { confirm: payload.confirm }, success: 'Version deleted.' })
  removing.value = null
  if (done) { await refresh(); await refreshLinks() }
}

// ───────── suivi ─────────
const states = [{ key: 'all', label: 'All' }, { key: 'active', label: 'Unused' }, { key: 'downloaded', label: 'Started' }, { key: 'completed', label: 'Completed' }, { key: 'expired', label: 'Expired' }, { key: 'revoked', label: 'Revoked' }]
const whos = [{ key: 'all', label: 'Everyone' }, { key: 'account', label: 'Signed in' }, { key: 'visitor', label: 'Visitors' }, { key: 'shared', label: 'Shared by admin' }]
const state = ref('all')
const who = ref('all')
const ip = ref('')
const user = ref(typeof route.query.user === 'string' ? route.query.user : '')
const page = ref(1)
watch([state, who, ip, user], () => { page.value = 1 })
const { data: links, refresh: refreshLinks, pending, error: linksError } = await useFetch<any>('/api/admin/app/links', {
  query: computed(() => ({ state: state.value, who: who.value, ip: ip.value || undefined, user: user.value || undefined, page: page.value })),
  key: 'admin-app-links',
  watch: [state, who, ip, user, page],
})

// Les liens vivent quelques minutes : relecture régulière tant que la page est ouverte
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => { refresh(); refreshLinks() }, 5_000) })
onBeforeUnmount(() => { if (timer) clearInterval(timer) })

const stateLabel: Record<string, string> = { active: 'Unused', downloaded: 'Started', completed: 'Completed', expired: 'Expired', revoked: 'Revoked', exhausted: 'Used up' }
const stateTone: Record<string, 'ok' | 'warn' | 'danger' | 'info' | 'muted'> = { active: 'info', downloaded: 'warn', completed: 'ok', expired: 'muted', revoked: 'danger', exhausted: 'muted' }

async function revoke(id: string) {
  if (await run(`/api/admin/app/links/${id}/revoke`, { success: 'Link withdrawn.' })) { await refreshLinks(); await refresh() }
}
const revokingAll = ref(false)
async function revokeAll() {
  const result = await run<{ revoked: number }>('/api/admin/app/links/revoke-all', { success: (r) => `${r.revoked} link(s) withdrawn.` })
  revokingAll.value = false
  if (result) { await refreshLinks(); await refresh() }
}

// ───────── lien partagé (créé ici) ─────────
const durations: { key: string, label: string, minutes: number | null }[] = [
  { key: '60', label: '1 hour', minutes: 60 }, { key: '1440', label: '1 day', minutes: 1440 }, { key: '4320', label: '3 days', minutes: 4320 },
  { key: '10080', label: '7 days', minutes: 10080 }, { key: '43200', label: '30 days', minutes: 43200 }, { key: 'never', label: 'No expiry', minutes: null }, { key: 'custom', label: 'Custom', minutes: -1 },
]
const share = reactive({ releaseId: '', duration: '1440', custom: 14, unit: 'days', limited: false, maxDownloads: 5, label: '' })
const sharing = ref(false)
const createdLink = ref<{ url: string, expiresAt: string | null, maxDownloads: number | null, version: string } | null>(null)
const copied = ref(false)
const shareMinutes = computed<number | null>(() => {
  if (share.duration === 'custom') return Math.round(Number(share.custom) * (share.unit === 'days' ? 1440 : share.unit === 'hours' ? 60 : 1))
  return durations.find((item) => item.key === share.duration)?.minutes ?? null
})
async function createLink() {
  if (sharing.value) return
  sharing.value = true
  try {
    createdLink.value = await $fetch<any>('/api/admin/app/links', {
      method: 'POST',
      body: { releaseId: share.releaseId || undefined, expiresInMinutes: shareMinutes.value, maxDownloads: share.limited ? Number(share.maxDownloads) : null, label: share.label },
    })
    copied.value = false
    ok('Link created. Copy it now: it is shown only once.')
    share.label = ''
    await refreshLinks()
    await refresh()
  } catch (problem) {
    fail(errorText(problem))
  } finally {
    sharing.value = false
  }
}
async function copyLink() {
  if (!createdLink.value) return
  await navigator.clipboard.writeText(createdLink.value.url)
  copied.value = true
  setTimeout(() => { copied.value = false }, 1500)
}

const published = computed(() => data.value?.releases.find((release: any) => release.published) ?? null)
const buildStatus = computed(() => data.value?.buildStatus ?? { status: 'idle', phase: 'idle', progress: 0, message: 'No Android release build is running.', versionName: '', versionCode: 0, startedAt: null, updatedAt: null, releaseId: null, sha256: null, logs: [] })
const buildLogLines = computed(() => buildStatus.value.logs ?? [])
const buildBusy = computed(() => buildStatus.value.status === 'running')
async function triggerBuild() {
  const done = await run('/api/admin/app/build', { method: 'POST', success: 'Android release build started.' })
  if (done) await refresh()
}
async function stopBuild() {
  const done = await run('/api/admin/app/build/stop', { method: 'POST', success: 'Android release build stopped.' })
  if (done) await refresh()
}
const shortHash = (hash: string) => `${hash.slice(0, 12)}…${hash.slice(-6)}`
</script>

<template>
  <div v-if="data" class="adm-page">
    <header class="adm-head">
      <div>
        <h2>Android app</h2>
        <p class="adm-sub">The APK offered on <span class="adm-mono">{{ usePlatformUrls().landingHost || 'the public website' }}</span>. Every visitor gets a different link: short-lived, limited in uses and tied to their browser session. Each one is tracked below.</p>
      </div>
    </header>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>
    <div v-if="!data.settings.enabled" class="adm-banner warn" role="status"><AppIcon name="alert" :size="15" /><span>The download is turned off: the site shows no button and no new link is issued.</span></div>
    <div v-else-if="!published" class="adm-banner warn" role="status"><AppIcon name="alert" :size="15" /><span>No version is published: the site shows no download button. Upload a version and publish it.</span></div>
    <div v-else class="adm-banner ok" role="status"><AppIcon name="checkCircle" :size="15" /><span>Version <strong>{{ published.versionName }}</strong> is offered on the site ({{ adminBytes(published.bytes) }}).</span></div>

    <section class="adm-card">
      <div class="adm-card-head">
        <h3>Activity</h3>
        <div class="seg" role="group" aria-label="Period">
          <button v-for="item in windows" :key="item.key" type="button" :class="{ on: windowKey === item.key }" :aria-pressed="windowKey === item.key" @click="windowKey = item.key">{{ item.label }}</button>
        </div>
      </div>
      <div class="adm-grid" style="margin-top: 12px">
        <div class="adm-card adm-kpi"><span class="label">Links issued</span><span class="v">{{ stats.links }}</span><span class="s">a visitor asked for the app</span></div>
        <div class="adm-card adm-kpi"><span class="label">Downloads started</span><span class="v">{{ stats.downloads }}</span><span class="s">a link was used</span></div>
        <div class="adm-card adm-kpi"><span class="label">Completed</span><span class="v">{{ stats.completed }}</span><span class="s">the whole file was sent</span></div>
        <div class="adm-card adm-kpi"><span class="label">Browser sessions</span><span class="v">{{ stats.sessions }}</span><span class="s">different visitors</span></div>
        <div class="adm-card adm-kpi"><span class="label">Signed-in accounts</span><span class="v">{{ stats.accounts }}</span><span class="s">with a Deplay account</span></div>
      </div>
    </section>

    <section class="adm-card">
      <h3>Download rules</h3>
      <p class="adm-muted" style="font-size: 12.5px; margin-bottom: 12px">Apply to new links. A link already issued keeps working until it expires, unless you withdraw it below.</p>
      <form class="adm-page" style="gap: 12px" @submit.prevent="saveRules">
        <label class="adm-check"><input v-model="rules.enabled" type="checkbox"><span>Offer the download on the site<br><span class="adm-muted">Off: the button disappears and every existing link stops working.</span></span></label>
        <label class="adm-check"><input v-model="rules.requireAccount" type="checkbox"><span>Require a Deplay account<br><span class="adm-muted">Visitors must be signed in to get a link. Their account is then recorded with each download.</span></span></label>
        <div class="adm-form-grid">
          <div class="adm-field"><label for="mins">Link lifetime (minutes)</label><input id="mins" v-model="rules.linkMinutes" class="adm-input" type="number" min="1" max="1440" required></div>
          <div class="adm-field"><label for="uses">Downloads per link</label><input id="uses" v-model="rules.maxDownloadsPerLink" class="adm-input" type="number" min="1" max="20" required></div>
          <div class="adm-field"><label for="iplim">Links per address and hour</label><input id="iplim" v-model="rules.linksPerIpPerHour" class="adm-input" type="number" min="1" max="500" required></div>
        </div>
        <div><button type="submit" class="btn btn-primary btn-small" :disabled="busy">Save rules</button></div>
      </form>
    </section>

    <section class="adm-card">
      <div class="adm-card-head">
        <h3>Release automation</h3>
        <div class="adm-actions" style="gap: 8px">
          <button v-if="buildBusy" type="button" class="btn btn-small btn-ghost-danger" @click="stopBuild">Stop build</button>
          <button type="button" class="btn btn-small btn-primary" :disabled="buildBusy" @click="triggerBuild">{{ buildBusy ? 'Building…' : 'Build now' }}</button>
        </div>
      </div>
      <div class="adm-upload-progress" style="margin-top: 12px" aria-live="polite">
        <div class="adm-progress-head">
          <span>{{ buildStatus.message || 'No Android release build is running.' }}</span>
          <strong>{{ buildStatus.progress }}%</strong>
        </div>
        <div class="adm-progress-bar" role="progressbar" :aria-valuenow="buildStatus.progress" aria-valuemin="0" aria-valuemax="100">
          <span :style="{ width: `${buildStatus.progress}%` }" />
        </div>
        <div class="adm-progress-meta" v-if="buildStatus.versionName">
          {{ buildStatus.versionName }} · code {{ buildStatus.versionCode || 0 }}
          <span v-if="buildStatus.sha256">· {{ shortHash(buildStatus.sha256) }}</span>
        </div>
      </div>

      <div v-if="buildLogLines.length" class="adm-logs" style="margin-top: 14px; max-height: 220px; overflow: auto; background: rgba(0,0,0,0.15); border-radius: 10px; padding: 10px 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; line-height: 1.5; color: #dfe9ff; white-space: pre-wrap;">
        <div v-for="(line, index) in buildLogLines" :key="`${line}-${index}`">{{ line }}</div>
      </div>
    </section>

    <section class="adm-card">
      <div class="adm-card-head">
        <h3>Versions</h3>
        <span class="adm-muted" style="font-size: 12px">{{ data.releases.length }} stored · {{ adminBytes(data.storageBytes) }}</span>
      </div>

      <form class="adm-page" style="gap: 12px; margin: 12px 0 16px" @submit.prevent="submitUpload">
        <div v-if="uploadProgress" class="adm-upload-progress" aria-live="polite">
          <div class="adm-progress-head">
            <span>{{ uploadStateLabel }}</span>
            <strong>{{ uploadProgress.percent }}%</strong>
          </div>
          <div class="adm-progress-bar" role="progressbar" :aria-valuenow="uploadProgress.percent" aria-valuemin="0" aria-valuemax="100">
            <span :style="{ width: `${uploadProgress.percent}%` }" />
          </div>
          <div class="adm-progress-meta">{{ formatBytes(uploadProgress.loaded) }} / {{ formatBytes(uploadProgress.total) }}</div>
        </div>
        <div class="adm-field">
          <label for="apk">APK file (signed, {{ data.limits.maxApkMb }} MB at most)</label>
          <input id="apk" ref="fileInput" type="file" accept=".apk,application/vnd.android.package-archive" class="adm-input" required @change="pick">
        </div>
        <div class="adm-form-grid">
          <div class="adm-field"><label for="vname">Version name</label><input id="vname" v-model="upload.versionName" class="adm-input" maxlength="32" placeholder="1.0.0" required></div>
          <div class="adm-field"><label for="vcode">Version code (optional)</label><input id="vcode" v-model="upload.versionCode" class="adm-input" type="number" min="0" placeholder="1"></div>
        </div>
        <div class="adm-field"><label for="vnotes">What changed (shown on the site, 600 characters at most)</label><textarea id="vnotes" v-model="upload.notes" class="adm-textarea" rows="2" maxlength="600" /></div>
        <label class="adm-check"><input v-model="upload.publish" type="checkbox"><span>Publish it now<br><span class="adm-muted">It replaces the version currently offered. Links issued for the old one stop working.</span></span></label>
        <div><button type="submit" class="btn btn-primary btn-small" :disabled="uploading || !upload.file || !upload.versionName">{{ uploading ? 'Uploading…' : 'Upload version' }}</button></div>
      </form>

      <div class="adm-scroll">
        <table class="adm-table">
          <thead><tr><th>Version</th><th>File</th><th>Uploaded</th><th>Links</th><th>Downloads</th><th>Status</th><th /></tr></thead>
          <tbody>
            <tr v-for="release in data.releases" :key="release.id">
              <td><div class="adm-cell"><span class="main">{{ release.versionName }}</span><span class="meta">{{ release.versionCode ? `code ${release.versionCode}` : 'no code' }}</span></div></td>
              <td><div class="adm-cell"><span class="main">{{ adminBytes(release.bytes) }}</span><span class="meta adm-mono" :title="release.sha256">{{ shortHash(release.sha256) }}</span></div></td>
              <td class="nowrap"><div class="adm-cell"><span class="main">{{ adminAgo(release.uploadedAt) }}</span><span class="meta">{{ release.uploadedBy }}</span></div></td>
              <td class="nowrap">{{ release.links }}</td>
              <td class="nowrap">{{ release.downloads }} <span class="adm-muted">({{ release.completed }} complete)</span></td>
              <td><AdminPill :tone="release.published ? 'ok' : 'muted'" :label="release.published ? 'Offered' : 'Not offered'" /></td>
              <td class="actions">
                <a :href="`/api/admin/app/releases/${release.id}/file`" class="btn btn-small"><AppIcon name="download" :size="13" /> APK</a>
                <button v-if="!release.published" type="button" class="btn btn-small btn-primary" :disabled="busy" @click="setPublished(release, true)">Publish</button>
                <button v-else type="button" class="btn btn-small" :disabled="busy" @click="setPublished(release, false)">Unpublish</button>
                <button type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="removing = { id: release.id, versionName: release.versionName }">Delete</button>
              </td>
            </tr>
            <tr v-if="!data.releases.length"><td colspan="7" class="adm-empty">No version yet. Upload the signed APK above.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="adm-card">
      <h3>Create a download link</h3>
      <p class="adm-muted" style="font-size: 12.5px; margin: 6px 0 12px">For a person you choose, without them visiting the site. It is not tied to a browser: anyone holding it can download until it expires, runs out of uses, or you withdraw it. The address is shown once.</p>
      <form class="adm-page" style="gap: 12px" @submit.prevent="createLink">
        <div class="adm-form-grid">
          <div class="adm-field">
            <label for="share-version">Version</label>
            <select id="share-version" v-model="share.releaseId" class="adm-input">
              <option value="">Published version{{ published ? ` (${published.versionName})` : ' — none' }}</option>
              <option v-for="release in data.releases" :key="release.id" :value="release.id">{{ release.versionName }}{{ release.published ? ' · published' : '' }}</option>
            </select>
          </div>
          <div class="adm-field"><label for="share-label">Note (who it is for)</label><input id="share-label" v-model="share.label" class="adm-input" maxlength="80" placeholder="e.g. Alice, beta tester"></div>
        </div>
        <div class="adm-field">
          <label>Valid for</label>
          <div class="adm-toolbar">
            <button v-for="item in durations" :key="item.key" type="button" class="adm-chip" :class="{ 'is-active': share.duration === item.key }" :aria-pressed="share.duration === item.key" @click="share.duration = item.key">{{ item.label }}</button>
          </div>
          <div v-if="share.duration === 'custom'" class="adm-toolbar" style="margin-top: 8px">
            <input v-model.number="share.custom" class="adm-input" style="max-width: 110px" type="number" min="1" max="3650" aria-label="Custom duration">
            <button v-for="unit in ['minutes', 'hours', 'days']" :key="unit" type="button" class="adm-chip" :class="{ 'is-active': share.unit === unit }" @click="share.unit = unit">{{ unit }}</button>
          </div>
          <p v-if="shareMinutes === null" class="adm-muted" style="font-size: 12.5px; margin-top: 6px">The link never expires. Withdraw it below when you no longer want it to work.</p>
        </div>
        <div class="adm-field">
          <label class="adm-check"><input v-model="share.limited" type="checkbox"><span>Limit the number of downloads<br><span class="adm-muted">Off: unlimited downloads until it expires.</span></span></label>
          <input v-if="share.limited" v-model.number="share.maxDownloads" class="adm-input" style="max-width: 130px; margin-top: 8px" type="number" min="1" max="1000000" aria-label="Maximum downloads">
        </div>
        <div><button type="submit" class="btn btn-primary" :disabled="sharing || (shareMinutes !== null && (!shareMinutes || shareMinutes < 5)) || (!share.releaseId && !published)">{{ sharing ? 'Creating…' : 'Create link' }}</button></div>
      </form>
      <div v-if="createdLink" class="adm-banner" style="margin-top: 14px" role="status">
        <p style="font-weight: 600; margin-bottom: 6px">Link for version {{ createdLink.version }} — {{ createdLink.expiresAt ? `valid until ${adminDate(createdLink.expiresAt)}` : 'no expiry' }}, {{ createdLink.maxDownloads ? `${createdLink.maxDownloads} download(s)` : 'unlimited downloads' }}</p>
        <div style="display: flex; gap: 8px; align-items: center">
          <code class="adm-mono" style="flex: 1; overflow-wrap: anywhere">{{ createdLink.url }}</code>
          <button type="button" class="btn btn-small" @click="copyLink">{{ copied ? 'Copied' : 'Copy' }}</button>
        </div>
      </div>
    </section>

    <section class="adm-card">
      <div class="adm-card-head">
        <h3>Download links</h3>
        <div class="adm-actions">
          <button type="button" class="btn btn-small" @click="refreshLinks()"><AppIcon name="refresh" :size="13" /> Refresh</button>
          <button type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="revokingAll = true">Withdraw all active links</button>
        </div>
      </div>
      <p class="adm-muted" style="font-size: 12.5px; margin: 6px 0 10px">One row per link issued. “Started” means the download began; “Completed” means the whole file was sent. Visitors' rows are kept 180 days; links you create are kept until you remove them.</p>

      <div class="adm-toolbar" style="margin-bottom: 10px">
        <button v-for="item in states" :key="item.key" type="button" class="adm-chip" :class="{ 'is-active': state === item.key }" :aria-pressed="state === item.key" @click="state = item.key">{{ item.label }}</button>
        <span class="adm-muted" aria-hidden="true">|</span>
        <button v-for="item in whos" :key="item.key" type="button" class="adm-chip" :class="{ 'is-active': who === item.key }" :aria-pressed="who === item.key" @click="who = item.key">{{ item.label }}</button>
        <input v-model.trim="ip" class="adm-input" style="max-width: 190px" placeholder="Filter by address" aria-label="Filter by address">
        <button v-if="user" type="button" class="adm-chip is-active" @click="user = ''">Account {{ user }} ✕</button>
      </div>

      <div v-if="linksError" class="adm-banner danger" role="alert">{{ errorText(linksError) }}</div>
      <div class="adm-scroll" :aria-busy="pending">
        <table class="adm-table">
          <thead><tr><th>Requested</th><th>Who</th><th>Version</th><th>Device</th><th>Address</th><th>Status</th><th>Uses</th><th /></tr></thead>
          <tbody>
            <tr v-for="item in links?.items ?? []" :key="item.id">
              <td class="nowrap"><div class="adm-cell"><span class="main">{{ adminAgo(item.createdAt) }}</span><span class="meta">{{ adminDate(item.createdAt) }}</span></div></td>
              <td>
                <NuxtLink v-if="item.user" :to="`/admin/users/${item.user.id}`" class="adm-link"><div class="adm-cell"><span class="main">{{ item.user.name }}</span><span class="meta">{{ item.user.email }}</span></div></NuxtLink>
                <div v-else-if="item.shared" class="adm-cell"><span class="main">{{ item.label || 'Shared link' }}</span><span class="meta">by {{ item.createdBy || 'an admin' }}</span></div>
                <span v-else class="adm-muted">Visitor</span>
              </td>
              <td class="nowrap">{{ item.version }}</td>
              <td><div class="adm-cell"><span class="main">{{ item.browser || '—' }}</span><span class="meta">{{ item.device }}</span></div></td>
              <td class="adm-mono nowrap">{{ item.ip || '—' }}</td>
              <td>
                <div class="adm-cell">
                  <AdminPill :tone="stateTone[item.status]" :label="stateLabel[item.status]" />
                  <span v-if="item.completedAt" class="meta">done {{ adminAgo(item.completedAt) }}</span>
                  <span v-else-if="item.revokedAt" class="meta">{{ item.revokedBy }}</span>
                  <span v-else-if="item.status === 'active' || (item.shared && item.status === 'downloaded')" class="meta">{{ item.expiresAt ? `until ${adminDate(item.expiresAt)}` : 'never expires' }}</span>
                </div>
              </td>
              <td class="nowrap">{{ item.downloads }}<template v-if="item.shared"> / {{ item.maxDownloads ?? '∞' }}</template></td>
              <td class="actions"><button v-if="item.status === 'active' || item.status === 'downloaded'" type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="revoke(item.id)">Withdraw</button></td>
            </tr>
            <tr v-if="links && !links.items.length"><td colspan="8" class="adm-empty">No link matches.</td></tr>
          </tbody>
        </table>
      </div>
      <AdminPager v-if="links" v-model:page="page" :page-size="links.pageSize" :total="links.total" />
    </section>

    <ConfirmDialog :open="removing !== null" :title="`Delete version ${removing?.versionName ?? ''}`" message="The file is deleted from the server. Links issued for it stop working. Tracking rows are kept." :confirm-word="removing?.versionName" confirm-label="Delete" danger :busy="busy" @cancel="removing = null" @confirm="removeRelease" />
    <ConfirmDialog :open="revokingAll" title="Withdraw all active links" message="Every link not yet used up or still downloading stops working now, including the ones you created. Visitors can ask for a new one." confirm-label="Withdraw all" danger :busy="busy" @cancel="revokingAll = false" @confirm="revokeAll" />
  </div>
</template>

<style scoped>
.seg { display: inline-flex; padding: 3px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg); }
.seg button { height: 28px; padding: 0 12px; border: 0; border-radius: 4px; background: transparent; color: var(--muted); font: inherit; font-size: 12.5px; cursor: pointer; }
.seg button.on { background: var(--card-hover); color: var(--text); box-shadow: inset 0 0 0 1px var(--border-strong); }

.adm-upload-progress { display: grid; gap: 8px; padding: 12px 14px; border: 1px solid var(--border); border-radius: var(--radius-md); background: linear-gradient(180deg, rgba(74, 144, 226, 0.06), transparent); }
.adm-progress-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 12.5px; color: var(--muted); }
.adm-progress-head strong { color: var(--text); font-size: 12.5px; }
.adm-progress-bar { position: relative; height: 10px; border-radius: 999px; background: var(--bg); border: 1px solid var(--border); overflow: hidden; }
.adm-progress-bar span { position: absolute; inset: 0 auto 0 0; border-radius: inherit; background: linear-gradient(90deg, var(--primary), #60a5fa); }
.adm-progress-meta { font-size: 11.5px; color: var(--muted); }
</style>
