<script setup lang="ts">
const route = useRoute()
const id = String(route.params.id)
useHead({ title: 'Bucket · Administration · Deplay' })

const path = computed(() => (typeof route.query.path === 'string' ? route.query.path : ''))
const { data: project, error: projectError } = await useFetch<any>(`/api/admin/projects/${id}`, { key: `admin-bucket:${id}` })
const { data, refresh, error, pending } = await useFetch<any>(`/api/admin/buckets/${id}/list`, { query: { path }, key: `admin-bucket-list:${id}`, watch: [path] })
const { run, busy } = useAdminAction()

const crumbs = computed(() => {
  const parts = path.value ? path.value.split('/') : []
  return parts.map((name, index) => ({ name, path: parts.slice(0, index + 1).join('/') }))
})
const join = (name: string) => (path.value ? `${path.value}/${name}` : name)

const target = ref<{ path: string, type: string } | null>(null)
async function remove(payload: { confirm: string }) {
  if (!target.value) return
  const result = await run<{ bytes: number, files: number, shares: number }>(`/api/admin/buckets/${id}/delete-entry`, { body: { path: target.value.path, confirm: payload.confirm }, success: (r) => `Deleted ${r.files} file(s), ${adminBytes(r.bytes)}.` })
  target.value = null
  if (result) await refresh()
}

</script>

<template>
  <div class="adm-page">
    <NuxtLink to="/admin/buckets" class="adm-muted back"><AppIcon name="arrowLeft" :size="13" /> Buckets</NuxtLink>

    <header v-if="project" class="adm-head">
      <div>
        <h2>{{ project.project.name }}</h2>
        <p class="adm-sub">
          Owner
          <NuxtLink v-if="project.ownerId" :to="`/admin/users/${project.ownerId}`" class="adm-link">{{ project.owner?.name ?? project.ownerId }}</NuxtLink>
          · {{ adminBytes(project.project.sourceBytes) }} · {{ project.project.fileCount }} file(s) · {{ project.shares }} public link(s)
        </p>
      </div>
      <div class="adm-actions"><NuxtLink :to="`/admin/projects/${id}`" class="btn btn-small">Project page</NuxtLink></div>
    </header>
    <div v-else-if="projectError" class="adm-banner danger" role="alert">{{ errorText(projectError, 'This bucket does not exist.') }}</div>

    <div class="adm-banner info" role="note"><AppIcon name="eye" :size="15" /><span>Browsing a bucket is recorded in the audit log. Delete only illegal or abusive content.</span></div>

    <nav class="crumbs" aria-label="Folder">
      <NuxtLink :to="{ query: {} }" class="adm-link">root</NuxtLink>
      <template v-for="crumb in crumbs" :key="crumb.path"> / <NuxtLink :to="{ query: { path: crumb.path } }" class="adm-link">{{ crumb.name }}</NuxtLink></template>
    </nav>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <div class="adm-scroll" :aria-busy="pending">
      <table class="adm-table">
        <thead><tr><th>Name</th><th class="num">Size</th><th>Modified</th><th /></tr></thead>
        <tbody>
          <tr v-for="entry in data?.entries ?? []" :key="entry.name">
            <td>
              <NuxtLink v-if="entry.type === 'folder'" :to="{ query: { path: join(entry.name) } }" class="adm-link"><AppIcon name="folder" :size="14" /> {{ entry.name }}</NuxtLink>
              <span v-else><AppIcon name="file" :size="14" /> {{ entry.name }}</span>
            </td>
            <td class="num">{{ entry.type === 'folder' ? '—' : adminBytes(entry.size) }}</td>
            <td class="nowrap">{{ adminDate(new Date(entry.mtime).toISOString()) }}</td>
            <td class="actions"><button type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="target = { path: join(entry.name), type: entry.type }">Delete…</button></td>
          </tr>
          <tr v-if="data && !data.entries.length"><td colspan="4" class="adm-empty">This folder is empty.</td></tr>
        </tbody>
      </table>
    </div>
    <p v-if="data?.truncated" class="adm-muted">Only the first entries are listed.</p>

    <ConfirmDialog :open="target !== null" :title="`Delete ${target?.type === 'folder' ? 'folder' : 'file'}`" message="It is deleted for good, with everything inside and its public links." confirm-label="Delete" danger :confirm-word="target?.path" :busy="busy" @cancel="target = null" @confirm="remove" />
  </div>
</template>

<style scoped>
.back {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  width: fit-content;
}

.crumbs {
  font-family: var(--font-mono);
  font-size: 12.5px;
  color: var(--muted);
  overflow-wrap: anywhere;
}
</style>
