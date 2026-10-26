<script setup lang="ts">
import type { IconName } from '~/constants/icons'

useHead({ title: 'News · Administration · Deplay' })

interface Entry { id: string, title: string, text: string, date: string, icon: string, link: string, newTab: boolean, action: 'none' | 'palette', published: boolean }
interface Draft { id: string | null, title: string, text: string, date: string, icon: string, click: 'link' | 'palette' | 'none', link: string, newTab: boolean, published: boolean }

const { data, refresh, error } = await useFetch<{ items: Entry[], stored: boolean, icons: string[], max: number }>('/api/admin/news', { key: 'admin-news' })
const { run, busy } = useAdminAction()

const today = () => new Date().toISOString().slice(0, 10)
const blank = (): Draft => ({ id: null, title: '', text: '', date: today(), icon: 'megaphone', click: 'link', link: '', newTab: false, published: true })
const draft = ref<Draft | null>(null)

function edit(entry: Entry) {
  draft.value = { id: entry.id, title: entry.title, text: entry.text, date: entry.date, icon: entry.icon, click: entry.action === 'palette' ? 'palette' : entry.link ? 'link' : 'none', link: entry.link, newTab: entry.newTab, published: entry.published }
}

const full = computed(() => (data.value?.items.length ?? 0) >= (data.value?.max ?? 20))
const external = computed(() => !!draft.value?.link.trim().startsWith('http'))

async function save() {
  const form = draft.value
  if (!form) return
  const body = {
    title: form.title,
    text: form.text,
    date: form.date,
    icon: form.icon,
    action: form.click === 'palette' ? 'palette' : 'none',
    link: form.click === 'link' ? form.link.trim() : '',
    newTab: form.click === 'link' && external.value ? form.newTab : false,
    published: form.published,
  }
  const result = form.id
    ? await run(`/api/admin/news/${form.id}`, { method: 'PATCH', body, success: 'Entry saved.' })
    : await run('/api/admin/news', { method: 'POST', body, success: form.published ? 'Entry published.' : 'Draft saved.' })
  if (result) {
    draft.value = null
    await refresh()
  }
}

async function toggle(entry: Entry) {
  if (await run(`/api/admin/news/${entry.id}`, { method: 'PATCH', body: { published: !entry.published }, success: entry.published ? 'Entry hidden.' : 'Entry published.' })) await refresh()
}

const target = ref<Entry | null>(null)
async function remove() {
  if (!target.value) return
  const result = await run(`/api/admin/news/${target.value.id}`, { method: 'DELETE', success: 'Entry deleted.' })
  target.value = null
  if (result) await refresh()
}

function dateLabel(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
function linkLabel(entry: Entry) {
  return entry.action === 'palette' ? 'opens the command palette' : entry.link ? entry.link.replace(/^https:\/\//, '') : 'no link'
}
</script>

<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h2>News</h2>
        <p class="adm-sub">The “What's new” card in every user's sidebar. Users see the five most recent published entries and can close each one.</p>
      </div>
      <button type="button" class="btn btn-primary btn-small" :disabled="full || draft !== null" @click="draft = blank()">New entry</button>
    </header>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>
    <div v-if="data && !data.stored" class="adm-banner info" role="status">
      <AppIcon name="info" :size="15" />
      <span>These are the built-in entries. Your first change saves the whole list here.</span>
    </div>
    <div v-if="full" class="adm-banner warning" role="status">The list holds {{ data?.max }} entries at most. Delete an old one to add another.</div>

    <section v-if="draft" class="adm-card" aria-label="Entry form">
      <h3>{{ draft.id ? 'Edit entry' : 'New entry' }}</h3>
      <form class="adm-page" style="gap: 12px; margin-top: 10px" @submit.prevent="save">
        <div class="adm-field"><label for="n-title">Title (80 characters at most)</label><input id="n-title" v-model="draft.title" class="adm-input" maxlength="80" required></div>
        <div class="adm-field"><label for="n-text">Text (200 characters at most, optional)</label><textarea id="n-text" v-model="draft.text" class="adm-textarea" rows="2" maxlength="200" /></div>
        <div class="adm-form-grid">
          <div class="adm-field"><label for="n-date">Date</label><input id="n-date" v-model="draft.date" class="adm-input" type="date" required></div>
          <div class="adm-field"><label for="n-icon">Icon</label><select id="n-icon" v-model="draft.icon" class="adm-select"><option v-for="icon in data?.icons ?? []" :key="icon" :value="icon">{{ icon }}</option></select></div>
          <div class="adm-field"><label for="n-click">When clicked</label><select id="n-click" v-model="draft.click" class="adm-select"><option value="link">Open a link</option><option value="palette">Open the command palette</option><option value="none">Nothing</option></select></div>
        </div>
        <div v-if="draft.click === 'link'" class="adm-field">
          <label for="n-link">Link: a path such as /settings?tab=notifications, or an https address</label>
          <input id="n-link" v-model="draft.link" class="adm-input" maxlength="300" placeholder="/settings or https://…">
          <label v-if="external" class="adm-check" style="margin-top: 8px"><input v-model="draft.newTab" type="checkbox"><span>Open in a new tab</span></label>
        </div>
        <label class="adm-check"><input v-model="draft.published" type="checkbox"><span>Published<br><span class="adm-muted">Unchecked, the entry is a draft that users do not see.</span></span></label>

        <div class="preview" aria-label="Preview">
          <span class="chip"><AppIcon :name="(draft.icon as IconName)" :size="16" /></span>
          <span class="txt">
            <span class="meta">{{ dateLabel(draft.date) }}</span>
            <strong>{{ draft.title || 'Title' }}</strong>
            <span v-if="draft.text" class="desc">{{ draft.text }}</span>
          </span>
        </div>

        <div class="adm-actions">
          <button type="submit" class="btn btn-primary btn-small" :disabled="busy">{{ draft.id ? 'Save' : draft.published ? 'Publish' : 'Save draft' }}</button>
          <button type="button" class="btn btn-small" :disabled="busy" @click="draft = null">Cancel</button>
        </div>
        <p v-if="draft.id" class="adm-muted" style="font-size: 12px">Users who already closed this entry will not see the change. To show something again to everyone, create a new entry.</p>
      </form>
    </section>

    <div class="adm-scroll">
      <table class="adm-table">
        <thead><tr><th>Entry</th><th>Date</th><th>Status</th><th>Click</th><th /></tr></thead>
        <tbody>
          <tr v-for="entry in data?.items ?? []" :key="entry.id">
            <td><div class="adm-cell"><span class="main"><AppIcon :name="(entry.icon as IconName)" :size="14" /> {{ entry.title }}</span><span v-if="entry.text" class="meta">{{ entry.text }}</span></div></td>
            <td class="nowrap">{{ dateLabel(entry.date) }}</td>
            <td><AdminPill :tone="entry.published ? 'ok' : 'warn'" :label="entry.published ? 'Published' : 'Draft'" /></td>
            <td class="adm-mono adm-muted" style="font-size: 12px">{{ linkLabel(entry) }}</td>
            <td class="actions">
              <button type="button" class="btn btn-small" :disabled="busy || draft !== null" @click="edit(entry)">Edit</button>
              <button type="button" class="btn btn-small" :disabled="busy" @click="toggle(entry)">{{ entry.published ? 'Hide' : 'Publish' }}</button>
              <button type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="target = entry">Delete</button>
            </td>
          </tr>
          <tr v-if="data && !data.items.length"><td colspan="5" class="adm-empty">No entry. The card is not shown to users.</td></tr>
        </tbody>
      </table>
    </div>

    <ConfirmDialog :open="target !== null" :title="`Delete “${target?.title ?? ''}”`" message="The entry disappears from every sidebar." confirm-label="Delete" danger :busy="busy" @cancel="target = null" @confirm="remove" />
  </div>
</template>

<style scoped>
.preview {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  max-width: 320px;
  padding: 12px;
  border: 1px solid var(--border-strong);
  border-radius: 12px;
  background: radial-gradient(120% 90% at 0% 0%, rgba(59, 130, 246, 0.13), transparent 62%), #0b0b0e;
}

.chip {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  border: 1px solid var(--primary-border);
  border-radius: 8px;
  background: var(--primary-soft);
  color: var(--primary);
}

.txt {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.meta {
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--subtle);
}

.txt strong {
  font-size: 13.5px;
  line-height: 1.3;
}

.desc {
  font-size: 12px;
  line-height: 1.4;
  color: var(--muted);
}
</style>
