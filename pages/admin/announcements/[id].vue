<script setup lang="ts">
import type { PublicAnnouncement } from '~/types/announcement'

const route = useRoute()
const id = String(route.params.id)
useHead({ title: 'Announcement · Administration · Deplay' })

const { data, refresh, error } = await useFetch<any>(`/api/admin/announcements/${id}`, { key: `admin-announcement-${id}` })
const { run, busy } = useAdminAction()
const { fail } = useToasts()

// ───────────── formulaire ─────────────

const toLocal = (iso: string | null) => {
  if (!iso) return ''
  const date = new Date(iso)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}
const toIso = (local: string) => (local ? new Date(local).toISOString() : null)

const form = reactive({ title: '', body: '', linkUrl: '', linkLabel: '', newTab: false, startsAt: '', endsAt: '', audience: 'everyone', newUserDays: 14 })
function fill() {
  if (!data.value) return
  form.title = data.value.title
  form.body = data.value.body
  form.linkUrl = data.value.linkUrl
  form.linkLabel = data.value.linkLabel
  form.newTab = data.value.newTab
  form.startsAt = toLocal(data.value.startsAt)
  form.endsAt = toLocal(data.value.endsAt)
  form.audience = data.value.audience
  form.newUserDays = data.value.newUserDays
}
fill()

const external = computed(() => form.linkUrl.trim().startsWith('http'))
const dirty = computed(() => !!data.value && (form.title !== data.value.title || form.body !== data.value.body || form.linkUrl !== data.value.linkUrl || form.linkLabel !== data.value.linkLabel || form.newTab !== data.value.newTab || form.startsAt !== toLocal(data.value.startsAt) || form.endsAt !== toLocal(data.value.endsAt) || form.audience !== data.value.audience || form.newUserDays !== data.value.newUserDays))

async function save() {
  const result = await run(`/api/admin/announcements/${id}`, {
    method: 'PATCH',
    body: { title: form.title, body: form.body, linkUrl: form.linkUrl.trim(), linkLabel: form.linkLabel, newTab: external.value ? form.newTab : false, startsAt: toIso(form.startsAt), endsAt: toIso(form.endsAt), audience: form.audience, newUserDays: Math.min(365, Math.max(1, Math.round(Number(form.newUserDays) || 14))) },
    success: 'Saved.',
  })
  if (result) { await refresh(); fill() }
}

// ───────────── état ─────────────

const phaseLabel = computed(() => ({ live: 'Live', scheduled: 'Scheduled', ended: 'Ended', draft: 'Draft' }[data.value?.phase as string] ?? ''))
const phaseTone = computed(() => (data.value?.phase === 'live' ? 'ok' : data.value?.phase === 'scheduled' ? 'info' : data.value?.phase === 'ended' ? 'muted' : 'warn'))
const confirm = ref<'publish' | 'end' | 'delete' | null>(null)
const seenAlready = computed(() => (data.value?.stats.viewers ?? 0) > 0)

async function changeState(to: 'published' | 'ended' | 'draft') {
  if (dirty.value) await save()
  const result = await run(`/api/admin/announcements/${id}/state`, { body: { to }, success: to === 'published' ? 'Published: users will see it on their next page load.' : to === 'ended' ? 'Ended: users no longer see it. The history is kept.' : 'Back to draft.' })
  confirm.value = null
  if (result) await refresh()
}

async function remove() {
  const result = await run(`/api/admin/announcements/${id}`, { method: 'DELETE', success: 'Draft deleted.' })
  confirm.value = null
  if (result) await navigateTo('/admin/announcements')
}

// ───────────── fichiers ─────────────

const uploading = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
async function upload(files: FileList | File[]) {
  const list = [...files]
  for (const [position, file] of list.entries()) {
    uploading.value = `Uploading ${position + 1} of ${list.length}: ${file.name}`
    const body = new FormData()
    body.append('file', file)
    try {
      await $fetch(`/api/admin/announcements/${id}/media`, { method: 'POST', body })
    } catch (e) {
      fail(`${file.name}: ${errorText(e)}`)
    }
  }
  uploading.value = ''
  if (fileInput.value) fileInput.value.value = ''
  await refresh()
}
function onPick(event: Event) {
  const files = (event.target as HTMLInputElement).files
  if (files?.length) upload(files)
}
function onDrop(event: DragEvent) {
  if (event.dataTransfer?.files?.length) upload(event.dataTransfer.files)
}

// Nouvel ordre du diaporama : appliqué tout de suite, puis enregistré ; en cas d'échec on relit la liste
async function saveOrder(ids: string[]) {
  if (!data.value) return
  const byId = new Map<string, any>(data.value.media.map((item: any) => [item.id, item]))
  data.value = { ...data.value, media: ids.map((mediaId) => byId.get(mediaId)) }
  const result = await run(`/api/admin/announcements/${id}/media/order`, { method: 'PUT', body: { ids }, success: 'Order saved.' })
  if (!result) await refresh()
}
async function saveAlt(mediaId: string, alt: string, previous: string) {
  if (alt === previous) return
  if (await run(`/api/admin/announcements/${id}/media/${mediaId}`, { method: 'PATCH', body: { alt }, success: 'Description saved.' })) await refresh()
}
async function removeMedia(mediaId: string) {
  if (await run(`/api/admin/announcements/${id}/media/${mediaId}`, { method: 'DELETE', success: 'File removed.' })) await refresh()
}

const size = (bytes: number) => adminBytes(bytes)

// ───────────── aperçu ─────────────

const previewing = ref(false)
const preview = computed<PublicAnnouncement>(() => ({
  id,
  title: form.title || 'Title',
  body: form.body,
  link: form.linkUrl.trim() ? { url: form.linkUrl.trim(), label: form.linkLabel || 'Learn more', newTab: external.value && form.newTab } : null,
  media: (data.value?.media ?? []).map((item: any) => ({ id: item.id, kind: item.kind, alt: item.alt, url: item.url })),
}))

// ───────────── historique ─────────────

const view = ref<'users' | 'events'>('users')
const filter = ref<'all' | 'clicked' | 'closed' | 'none'>('all')
const search = ref('')
const q = ref('')
const page = ref(1)
let typing: ReturnType<typeof setTimeout> | undefined
watch(search, (value) => {
  if (typing) clearTimeout(typing)
  typing = setTimeout(() => { q.value = value.trim(); page.value = 1 }, 300)
})
watch([view, filter], () => { page.value = 1 })

const query = computed(() => ({ view: view.value, filter: filter.value, q: q.value, page: page.value }))
const { data: history, pending, refresh: refreshHistory } = await useFetch<any>(`/api/admin/announcements/${id}/views`, { query, key: `admin-announcement-views-${id}`, watch: [query] })
const filters = computed(() => (view.value === 'users'
  ? [{ key: 'all', label: 'Everyone' }, { key: 'clicked', label: 'Followed the link' }, { key: 'closed', label: 'Closed' }, { key: 'none', label: 'No action' }]
  : [{ key: 'all', label: 'All events' }, { key: 'none', label: 'Views' }, { key: 'closed', label: 'Closes' }, { key: 'clicked', label: 'Clicks' }]))
const exportUrl = (format: 'csv' | 'json') => `/api/admin/announcements/${id}/export?${new URLSearchParams({ format, filter: filter.value, q: q.value }).toString()}`

const outcomeTone = (outcome: string) => (outcome === 'clicked' ? 'ok' : outcome === 'closed' ? 'muted' : 'warn')
const outcomeLabel = (outcome: string) => ({ clicked: 'Followed the link', closed: 'Closed', none: 'No action yet' }[outcome] ?? outcome)
const eventLabel = (value: string) => ({ viewed: 'Saw it', closed: 'Closed it', clicked: 'Followed the link' }[value] ?? value)
const eventTone = (value: string) => (value === 'clicked' ? 'ok' : value === 'closed' ? 'muted' : 'info')
const via = (value: string) => ({ button: 'with a button', escape: 'with Escape', backdrop: 'by clicking outside' }[value] ?? '')
const span = (ms: number | null) => (ms === null ? '—' : adminSpan(ms))
const percent = (part: number) => (data.value?.stats.viewers ? `${Math.round((part / data.value.stats.viewers) * 100)}%` : '—')

async function reloadAll() {
  await Promise.all([refresh(), refreshHistory()])
}
</script>

<template>
  <div v-if="data" class="adm-page">
    <header class="adm-head">
      <div>
        <p class="adm-sub"><NuxtLink to="/admin/announcements" class="adm-link">← Announcements</NuxtLink></p>
        <h2>{{ data.title }} <AdminPill :tone="phaseTone" :label="phaseLabel" /></h2>
        <p class="adm-sub">
          <template v-if="data.publishedAt">Published {{ adminDate(data.publishedAt) }}. </template>
          <template v-if="data.phase === 'scheduled'">Shown from {{ adminDate(data.startsAt) }}. </template>
          <template v-if="data.endsAt">{{ data.phase === 'ended' ? 'Ended' : 'Shown until' }} {{ adminDate(data.endsAt) }}.</template>
        </p>
      </div>
      <div class="adm-actions">
        <button type="button" class="btn btn-small" @click="previewing = true">Preview</button>
        <button v-if="data.status === 'draft'" type="button" class="btn btn-primary btn-small" :disabled="busy" @click="confirm = 'publish'">Publish</button>
        <button v-if="data.status === 'ended'" type="button" class="btn btn-primary btn-small" :disabled="busy" @click="confirm = 'publish'">Publish again</button>
        <button v-if="data.status === 'published'" type="button" class="btn btn-small btn-danger" :disabled="busy" @click="confirm = 'end'">End</button>
        <button v-if="data.status === 'published' && !seenAlready" type="button" class="btn btn-small" :disabled="busy" @click="changeState('draft')">Back to draft</button>
        <button v-if="data.status === 'draft' && !seenAlready" type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="confirm = 'delete'">Delete</button>
      </div>
    </header>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>
    <div v-if="data.status === 'published'" class="adm-banner info" role="status">
      <AppIcon name="info" :size="15" />
      <span>This announcement is live. Changes you save appear for users who have not closed it yet; those who did will not see it again.</span>
    </div>

    <section class="adm-grid" aria-label="Results">
      <div class="adm-card adm-kpi"><span class="label">Seen by</span><span class="v">{{ data.stats.viewers }}</span><span class="s">{{ data.stats.views }} display{{ data.stats.views === 1 ? '' : 's' }} in total</span></div>
      <div class="adm-card adm-kpi"><span class="label">Followed the link</span><span class="v">{{ data.stats.clicked }}</span><span class="s">{{ data.linkUrl ? `${percent(data.stats.clicked)} of viewers` : 'no link' }}</span></div>
      <div class="adm-card adm-kpi"><span class="label">Closed</span><span class="v">{{ data.stats.closed }}</span><span class="s">{{ percent(data.stats.closed) }} of viewers</span></div>
      <div class="adm-card adm-kpi"><span class="label">No action yet</span><span class="v">{{ data.stats.none }}</span><span class="s">will see it again after an hour</span></div>
      <div class="adm-card adm-kpi"><span class="label">Average time to act</span><span class="v">{{ span(data.stats.avgActionMs) }}</span><span class="s">from display to close or click</span></div>
    </section>

    <section class="adm-card">
      <h3>Content</h3>
      <form class="adm-page" style="gap: 12px; margin-top: 10px" @submit.prevent="save">
        <div class="adm-field"><label for="a-title">Title (100 characters at most)</label><input id="a-title" v-model="form.title" class="adm-input" maxlength="100" required></div>
        <div class="adm-field"><label for="a-body">Text (1,500 characters at most; line breaks are kept)</label><textarea id="a-body" v-model="form.body" class="adm-textarea" rows="5" maxlength="1500" /></div>
        <div class="adm-form-grid">
          <div class="adm-field"><label for="a-url">Link (a path such as /settings, or an https address)</label><input id="a-url" v-model="form.linkUrl" class="adm-input" maxlength="300" placeholder="https://…"></div>
          <div class="adm-field"><label for="a-label">Button text (default “Learn more”)</label><input id="a-label" v-model="form.linkLabel" class="adm-input" maxlength="40" :disabled="!form.linkUrl.trim()"></div>
        </div>
        <label v-if="external" class="adm-check"><input v-model="form.newTab" type="checkbox"><span>Open the link in a new tab</span></label>
        <div class="adm-form-grid">
          <div class="adm-field"><label for="a-from">Show from (optional)</label><input id="a-from" v-model="form.startsAt" class="adm-input" type="datetime-local"></div>
          <div class="adm-field"><label for="a-to">Show until (optional)</label><input id="a-to" v-model="form.endsAt" class="adm-input" type="datetime-local"></div>
        </div>
        <div class="adm-form-grid">
          <div class="adm-field"><label for="a-aud">Who sees it</label><select id="a-aud" v-model="form.audience" class="adm-select"><option value="everyone">Everyone</option><option value="new">New users only (welcome message)</option></select></div>
          <div v-if="form.audience === 'new'" class="adm-field"><label for="a-days">Account created in the last (days)</label><input id="a-days" v-model.number="form.newUserDays" class="adm-input" type="number" min="1" max="365"></div>
        </div>
        <div class="adm-actions"><button type="submit" class="btn btn-primary btn-small" :disabled="busy || !dirty">Save</button><span v-if="dirty" class="adm-muted" style="font-size: 12.5px">Unsaved changes</span></div>
      </form>
    </section>

    <section class="adm-card">
      <h3>Images, GIFs and videos <span class="adm-muted" style="font-weight: 400">· {{ data.media.length }} of {{ data.limits.maxMedia }}</span></h3>
      <p class="adm-muted" style="font-size: 12.5px; margin: 4px 0 12px">Several files make a slideshow, in the order below. PNG, JPEG, WebP up to {{ data.limits.imageMb }} MB, GIF up to {{ data.limits.gifMb }} MB, MP4 or WebM up to {{ data.limits.videoMb }} MB. Add a short description for people who use a screen reader.</p>

      <SortableList v-if="data.media.length" :items="data.media" :label="(item: any) => item.name || item.kind" :disabled="busy" class="files" @reorder="saveOrder">
        <template #default="{ item, index: position }">
          <div class="file">
            <div class="thumb"><img v-if="item.kind === 'image'" :src="item.url" :alt="item.alt" draggable="false"><video v-else :src="`${item.url}#t=0.1`" muted preload="metadata" /><span class="pos">{{ position + 1 }}</span></div>
            <div class="info">
              <strong>{{ item.name || item.kind }}</strong>
              <span class="adm-muted adm-mono" style="font-size: 11.5px">{{ item.mime }} · {{ size(item.bytes) }}</span>
              <input class="adm-input" :value="item.alt" maxlength="200" placeholder="Description (optional)" :aria-label="`Description of file ${position + 1}`" @change="saveAlt(item.id, ($event.target as HTMLInputElement).value, item.alt)">
            </div>
            <div class="adm-actions">
              <button type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="removeMedia(item.id)">Remove</button>
            </div>
          </div>
        </template>
      </SortableList>
      <p v-if="data.media.length > 1" class="adm-muted" style="font-size: 12px; margin: -2px 0 12px">Drag the handle on the left to change the order of the slideshow. With the keyboard: focus the handle, press space, use the arrow keys, then space again.</p>

      <div class="drop" :class="{ full: data.media.length >= data.limits.maxMedia }" @dragover.prevent @drop.prevent="onDrop">
        <input ref="fileInput" type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm" class="pick" :disabled="!!uploading || data.media.length >= data.limits.maxMedia" @change="onPick">
        <span v-if="uploading">{{ uploading }}…</span>
        <span v-else-if="data.media.length >= data.limits.maxMedia" class="adm-muted">The limit of {{ data.limits.maxMedia }} files is reached.</span>
        <span v-else class="adm-muted">Drop files here or choose them. You can pick several at once.</span>
      </div>
    </section>

    <section class="adm-card">
      <div class="adm-card-head">
        <h3>Who saw it</h3>
        <div class="adm-actions">
          <a :href="exportUrl('csv')" class="btn btn-small"><AppIcon name="download" :size="13" /> CSV</a>
          <a :href="exportUrl('json')" class="btn btn-small"><AppIcon name="download" :size="13" /> JSON</a>
          <button type="button" class="btn btn-small" @click="reloadAll"><AppIcon name="refresh" :size="13" /> Refresh</button>
        </div>
      </div>

      <div class="adm-toolbar" style="margin: 10px 0">
        <div class="seg" role="group" aria-label="View">
          <button type="button" :class="{ on: view === 'users' }" :aria-pressed="view === 'users'" @click="view = 'users'">Accounts</button>
          <button type="button" :class="{ on: view === 'events' }" :aria-pressed="view === 'events'" @click="view = 'events'">Events</button>
        </div>
        <button v-for="item in filters" :key="item.key" type="button" class="adm-chip" :class="{ 'is-active': filter === item.key }" :aria-pressed="filter === item.key" @click="filter = item.key as any">{{ item.label }}</button>
        <input v-model="search" class="adm-input grow" type="search" placeholder="Search a name or e-mail" aria-label="Search accounts">
      </div>

      <div class="adm-scroll" :aria-busy="pending">
        <table v-if="view === 'users'" class="adm-table">
          <thead><tr><th>Account</th><th>First seen</th><th>Displays</th><th>Action</th><th>Time to act</th><th>Slides seen</th></tr></thead>
          <tbody>
            <tr v-for="row in history?.items ?? []" :key="row.id">
              <td><div class="adm-cell"><NuxtLink v-if="row.user" :to="`/admin/users/${row.userId}`" class="main adm-link">{{ row.user.name }}</NuxtLink><span v-else class="main adm-muted">Deleted account</span><span class="meta">{{ row.user?.email ?? row.userId }}</span></div></td>
              <td class="nowrap">{{ adminDate(row.firstViewedAt) }}</td>
              <td class="nowrap">{{ row.views }}<span v-if="row.views > 1" class="adm-muted"> · last {{ adminAgo(row.lastViewedAt) }}</span></td>
              <td><div class="adm-cell"><span><AdminPill :tone="outcomeTone(row.outcome)" :label="outcomeLabel(row.outcome)" /></span><span v-if="row.clickedAt || row.closedAt" class="meta">{{ adminDate(row.clickedAt ?? row.closedAt) }}<template v-if="!row.clickedAt && row.closeVia"> · {{ via(row.closeVia) }}</template></span></div></td>
              <td class="nowrap">{{ span(row.actionMs) }}</td>
              <td class="nowrap">{{ data.media.length ? `${row.slidesSeen} of ${data.media.length}` : '—' }}</td>
            </tr>
            <tr v-if="history && !history.items.length"><td colspan="6" class="adm-empty">Nobody matches. Users see a published announcement on their next page load.</td></tr>
          </tbody>
        </table>

        <table v-else class="adm-table">
          <thead><tr><th>When</th><th>Account</th><th>Event</th><th>After</th></tr></thead>
          <tbody>
            <tr v-for="row in history?.items ?? []" :key="row.id">
              <td class="nowrap">{{ adminDate(row.at) }}</td>
              <td><div class="adm-cell"><NuxtLink v-if="row.user" :to="`/admin/users/${row.userId}`" class="main adm-link">{{ row.user.name }}</NuxtLink><span v-else class="main adm-muted">Deleted account</span><span class="meta">{{ row.user?.email ?? row.userId }}</span></div></td>
              <td><div class="adm-cell"><span><AdminPill :tone="eventTone(row.event)" :label="eventLabel(row.event)" /></span><span v-if="row.event === 'closed' && row.detail" class="meta">{{ via(row.detail) }}</span></div></td>
              <td class="nowrap">{{ row.event === 'viewed' ? '—' : span(row.ms) }}</td>
            </tr>
            <tr v-if="history && !history.items.length"><td colspan="4" class="adm-empty">No event matches.</td></tr>
          </tbody>
        </table>
      </div>

      <AdminPager v-if="history" v-model:page="page" :page-size="history.pageSize" :total="history.total" />
      <p class="adm-muted" style="font-size: 12px; margin-top: 8px">A display is counted once per 10 minutes and per account. “Time to act” runs from the moment the window opened to the close or the click. The raw events are kept for a year.</p>
    </section>

    <AnnouncementModal v-if="previewing" :announcement="preview" preview @close="previewing = false" @link="previewing = false" />
    <ConfirmDialog :open="confirm === 'publish'" :title="data.status === 'ended' ? 'Publish this announcement again' : 'Publish this announcement'" message="Every signed-in user will see the window on their next page load, once. You can end it at any time; the history stays." confirm-label="Publish" :busy="busy" @cancel="confirm = null" @confirm="changeState('published')" />
    <ConfirmDialog :open="confirm === 'end'" title="End this announcement" message="Users no longer see it. The history of who saw it and what they did is kept." confirm-label="End" danger :busy="busy" @cancel="confirm = null" @confirm="changeState('ended')" />
    <ConfirmDialog :open="confirm === 'delete'" title="Delete this draft" message="The draft and its files are deleted. Nobody has seen it." confirm-label="Delete" danger :busy="busy" @cancel="confirm = null" @confirm="remove" />
  </div>
</template>

<style scoped>
.files { margin-bottom: 12px; }
.file { display: grid; grid-template-columns: 120px minmax(0, 1fr) auto; align-items: center; gap: 14px; }
.thumb { position: relative; width: 120px; height: 68px; overflow: hidden; border-radius: 6px; background: #050506; }
.thumb img, .thumb video { width: 100%; height: 100%; object-fit: cover; display: block; user-select: none; -webkit-user-drag: none; }
.pos { position: absolute; left: 5px; top: 5px; display: grid; place-items: center; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px; background: rgba(0, 0, 0, 0.7); color: #fff; font-family: var(--font-mono); font-size: 11px; }
.info { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.info strong { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.drop { position: relative; display: grid; place-items: center; min-height: 84px; padding: 16px; border: 1px dashed var(--border-strong); border-radius: var(--radius); font-size: 13px; text-align: center; }
.drop:hover:not(.full) { border-color: var(--primary-border); background: var(--primary-soft); }
.pick { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.pick:disabled { cursor: default; }
.seg { display: inline-flex; padding: 3px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg); }
.seg button { height: 28px; padding: 0 12px; border: 0; border-radius: 4px; background: transparent; color: var(--muted); font: inherit; font-size: 12.5px; cursor: pointer; }
.seg button.on { background: var(--card-hover); color: var(--text); box-shadow: inset 0 0 0 1px var(--border-strong); }
@media (max-width: 720px) { .file { grid-template-columns: minmax(0, 1fr); } .thumb { width: 100%; height: 140px; } }
</style>
