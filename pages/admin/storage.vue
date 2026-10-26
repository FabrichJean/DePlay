<script setup lang="ts">
useHead({ title: 'Storage · Administration · Deplay' })

const { data, refresh, pending, error } = await useFetch<any>('/api/admin/storage', { key: 'admin-storage' })
const { run, busy } = useAdminAction()

const folderLabels: Record<string, string> = {
  projects: 'Uploaded projects', workspaces: 'Shell workspaces', buckets: 'Buckets', builds: 'Build folders', releases: 'Kept versions (rollback)',
  sites: 'Published sites', thumbnails: 'Thumbnails', cache: 'npm caches',
}
const kindLabels: Record<string, string> = {
  'project-files': 'Project files', workspace: 'Workspace', 'workspace-home': 'Shell home', bucket: 'Bucket', build: 'Build folder', thumbnail: 'Thumbnail', cache: 'npm cache', site: 'Published site',
}

const target = ref<{ kind: string, name: string, bytes: number | null } | null>(null)
async function remove(payload: { confirm: string }) {
  if (!target.value) return
  const result = await run<{ bytes: number | null }>('/api/admin/storage/remove-orphan', { body: { kind: target.value.kind, name: target.value.name, confirm: payload.confirm }, success: (r) => `Removed${r.bytes ? `, ${adminBytes(r.bytes)} freed` : ''}.` })
  target.value = null
  if (result) await refresh()
}

const tone = (percent: number) => (percent >= 90 ? 'danger' : percent >= 80 ? 'warn' : '')
</script>

<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h2>Storage</h2>
        <p class="adm-sub">Disk usage, the biggest accounts, and leftovers nobody owns any more.</p>
      </div>
      <div class="adm-actions"><button type="button" class="btn btn-small" :disabled="pending" @click="refresh()"><AppIcon name="refresh" :size="13" /> {{ pending ? 'Scanning…' : 'Rescan' }}</button></div>
    </header>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <template v-if="data">
      <section class="adm-grid">
        <div v-for="volume in data.volumes" :key="volume.mount" class="adm-card adm-kpi">
          <span class="label">Volume {{ volume.mount }}</span>
          <span class="v">{{ volume.percent }}%</span>
          <span class="adm-bar" :class="tone(volume.percent)" style="margin-top: 6px"><i :style="{ width: `${volume.percent}%` }" /></span>
          <span class="s">{{ adminBytes(volume.usedBytes) }} of {{ adminBytes(volume.totalBytes) }} · {{ adminBytes(volume.freeBytes) }} free</span>
        </div>
      </section>

      <div class="adm-grid-2">
        <section class="adm-card">
          <h3>Folders</h3>
          <dl class="adm-kv" style="grid-template-columns: 1fr">
            <div v-for="folder in data.folders" :key="folder.key" class="row">
              <dt>{{ folderLabels[folder.key] ?? folder.key }}<br><span class="adm-mono adm-muted path">{{ folder.path }}</span></dt>
              <dd>{{ adminBytes(folder.bytes) }}</dd>
            </div>
          </dl>
        </section>

        <section class="adm-card">
          <h3>Largest accounts</h3>
          <p v-if="!data.top.length" class="adm-muted">No stored project.</p>
          <ul v-else class="top">
            <li v-for="row in data.top" :key="row.ownerId">
              <div class="line"><NuxtLink :to="`/admin/users/${row.ownerId}`" class="adm-link">{{ row.owner?.name ?? row.ownerId }}</NuxtLink><span class="adm-mono">{{ adminBytes(row.bytes) }}</span></div>
              <div class="adm-bar" :class="tone(adminPercent(row.bytes, row.quotaBytes))"><i :style="{ width: `${adminPercent(row.bytes, row.quotaBytes)}%` }" /></div>
              <span class="adm-muted" style="font-size: 12px">{{ row.projects }} project(s) · quota {{ adminBytes(row.quotaBytes) }}</span>
            </li>
          </ul>
        </section>
      </div>

      <section class="adm-card">
        <div class="adm-card-head"><h3>Leftovers ({{ data.orphans.length }})</h3></div>
        <p class="adm-muted" style="font-size: 12.5px; margin-bottom: 10px">Folders with no project or account behind them, usually left by an interrupted deletion. Nothing is removed automatically (the worker only cleans published sites and containers). Check before deleting: a workspace may hold work its owner still wants.</p>
        <div v-if="data.orphans.length" class="adm-scroll">
          <table class="adm-table">
            <thead><tr><th>Kind</th><th>Name</th><th class="num">Size</th><th>Last change</th><th>Why</th><th /></tr></thead>
            <tbody>
              <tr v-for="orphan in data.orphans" :key="`${orphan.kind}/${orphan.name}`">
                <td>{{ kindLabels[orphan.kind] ?? orphan.kind }}</td>
                <td class="adm-mono">{{ orphan.name }}</td>
                <td class="num">{{ adminBytes(orphan.bytes) }}</td>
                <td class="nowrap">{{ adminAgo(orphan.modifiedAt) }}</td>
                <td class="adm-muted">{{ orphan.reason }}</td>
                <td class="actions"><button type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="target = { kind: orphan.kind, name: orphan.name, bytes: orphan.bytes }">Delete…</button></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="adm-muted">Nothing to clean up.</p>
      </section>
    </template>

    <ConfirmDialog :open="target !== null" title="Delete this leftover" :message="`${target?.name ?? ''} (${adminBytes(target?.bytes)}) is deleted for good.`" confirm-label="Delete" danger :confirm-word="target?.name" :busy="busy" @cancel="target = null" @confirm="remove" />
  </div>
</template>

<style scoped>
.row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 0;
  border-bottom: 1px solid var(--border);
}

.row:last-child {
  border-bottom: 0;
}

.row dt {
  min-width: 0;
  overflow-wrap: anywhere;
}

.path {
  font-size: 11px;
}

.row dd {
  margin: 0;
  font-family: var(--font-mono);
  white-space: nowrap;
}

.top {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.line {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 4px;
}
</style>
