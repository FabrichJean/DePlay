<script setup lang="ts">
useHead({ title: 'Announcements · Administration · Deplay' })

const { data, refresh, error } = await useFetch<any>('/api/admin/announcements', { key: 'admin-announcements' })
const { run, busy } = useAdminAction()

const title = ref('')
const creating = ref(false)

async function create() {
  const name = title.value.trim()
  if (!name) return
  const result = await run<{ id: string }>('/api/admin/announcements', { body: { title: name }, success: 'Draft created.' })
  if (result) {
    creating.value = false
    title.value = ''
    await navigateTo(`/admin/announcements/${result.id}`)
  }
}

const tone = (phase: string) => (phase === 'live' ? 'ok' : phase === 'scheduled' ? 'info' : phase === 'ended' ? 'muted' : 'warn')
const label = (phase: string) => ({ live: 'Live', scheduled: 'Scheduled', ended: 'Ended', draft: 'Draft' }[phase] ?? phase)
const percent = (part: number, total: number) => (total ? `${Math.round((part / total) * 100)}%` : '—')
</script>

<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h2>Announcements</h2>
        <p class="adm-sub">A window shown once to every signed-in user (or only to new accounts, for a welcome message): a text, a link and any number of images, GIFs or videos. You see who saw it, when, and whether they closed it or followed the link.</p>
      </div>
      <button type="button" class="btn btn-primary btn-small" :disabled="creating" @click="creating = true">New announcement</button>
    </header>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <form v-if="creating" class="adm-card create" @submit.prevent="create">
      <div class="adm-field grow"><label for="a-title">Title</label><input id="a-title" v-model="title" class="adm-input" maxlength="100" required autofocus placeholder="What is new?"></div>
      <div class="adm-actions">
        <button type="submit" class="btn btn-primary btn-small" :disabled="busy || !title.trim()">Create draft</button>
        <button type="button" class="btn btn-small" @click="creating = false">Cancel</button>
      </div>
    </form>

    <div class="adm-scroll">
      <table class="adm-table">
        <thead><tr><th>Announcement</th><th>State</th><th>Files</th><th>Seen by</th><th>Followed the link</th><th>Closed</th><th>No action</th><th>Created</th></tr></thead>
        <tbody>
          <tr v-for="item in data?.items ?? []" :key="item.id">
            <td><div class="adm-cell"><NuxtLink :to="`/admin/announcements/${item.id}`" class="main adm-link">{{ item.title }}</NuxtLink><span v-if="item.body" class="meta">{{ item.body.slice(0, 90) }}{{ item.body.length > 90 ? '…' : '' }}</span></div></td>
            <td><div class="adm-cell"><span><AdminPill :tone="tone(item.phase)" :label="label(item.phase)" /> <AdminPill v-if="item.audience === 'new'" tone="info" :label="`New users · ${item.newUserDays} d`" /></span><span v-if="item.startsAt && item.phase === 'scheduled'" class="meta">from {{ adminDate(item.startsAt) }}</span><span v-else-if="item.endsAt" class="meta">until {{ adminDate(item.endsAt) }}</span></div></td>
            <td class="nowrap">{{ item.media.length || '—' }}</td>
            <td class="nowrap">{{ item.stats.viewers }}</td>
            <td class="nowrap">{{ item.stats.clicked }} <span class="adm-muted">{{ item.link || item.linkUrl ? percent(item.stats.clicked, item.stats.viewers) : '' }}</span></td>
            <td class="nowrap">{{ item.stats.closed }}</td>
            <td class="nowrap">{{ item.stats.none }}</td>
            <td class="nowrap">{{ adminAgo(item.createdAt) }}</td>
          </tr>
          <tr v-if="data && !data.items.length"><td colspan="8" class="adm-empty">No announcement yet.</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.create { display: flex; align-items: flex-end; gap: 12px; flex-wrap: wrap; }
.create .grow { flex: 1 1 320px; }
</style>
