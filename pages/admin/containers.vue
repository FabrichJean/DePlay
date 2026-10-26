<script setup lang="ts">
useHead({ title: 'Containers · Administration · Deplay' })

const { data, refresh, pending, error } = await useFetch<any>('/api/admin/containers', { key: 'admin-containers' })
const { run, busy } = useAdminAction()

let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => refresh(), 15_000) })
onBeforeUnmount(() => { if (timer) clearInterval(timer) })

const kind = ref('all')
const visible = computed(() => (data.value?.items ?? []).filter((item: any) => kind.value === 'all' || item.kind === kind.value || (kind.value === 'orphan' && item.orphan)))

type Verb = 'restart' | 'stop' | 'kill' | 'remove'
const pending_ = ref<{ name: string, verb: Verb, kind: string, orphan: boolean } | null>(null)
async function confirm() {
  const target = pending_.value
  if (!target) return
  const result = await run<{ note: string }>(`/api/admin/containers/${encodeURIComponent(target.name)}/${target.verb}`, { success: (r) => `${target.name}: done.${r.note ? ` ${r.note}` : ''}` })
  pending_.value = null
  if (result) await refresh()
}

const stateTone = (state: string) => (state === 'running' ? 'ok' : state === 'exited' || state === 'stopped' ? 'muted' : 'warn')
const kindLabel: Record<string, string> = { service: 'Web service', shell: 'Shell', build: 'Build', other: 'Other' }
</script>

<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h2>Containers</h2>
        <p class="adm-sub">What podman runs for builds, web services and shells.</p>
      </div>
      <div class="adm-actions"><button type="button" class="btn btn-small" :disabled="pending" @click="refresh()"><AppIcon name="refresh" :size="13" /> Refresh</button></div>
    </header>

    <div v-if="data && !data.available" class="adm-banner warn" role="status"><AppIcon name="alert" :size="15" /><span>podman is not reachable from the app on this machine, so no container can be listed.</span></div>
    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <div class="adm-toolbar">
      <button v-for="item in [['all', 'All'], ['service', 'Web services'], ['shell', 'Shells'], ['build', 'Builds'], ['orphan', 'Leftovers']]" :key="item[0]" type="button" class="adm-chip" :class="{ 'is-active': kind === item[0] }" :aria-pressed="kind === item[0]" @click="kind = item[0]">{{ item[1] }}</button>
    </div>

    <div class="adm-scroll" :aria-busy="pending">
      <table class="adm-table">
        <thead><tr><th>Container</th><th>Kind</th><th>State</th><th>Project / owner</th><th class="num">CPU</th><th class="num">Memory</th><th>Up</th><th /></tr></thead>
        <tbody>
          <tr v-for="item in visible" :key="item.name">
            <td><span class="adm-mono">{{ shortId(item.name) }}</span></td>
            <td>{{ kindLabel[item.kind] }}</td>
            <td><AdminPill :tone="stateTone(item.state)" :label="item.state" /> <AdminPill v-if="item.orphan" tone="warn" label="leftover" /></td>
            <td>
              <template v-if="item.project">
                <NuxtLink :to="`/admin/projects/${item.project.id}`" class="adm-link">{{ item.project.name }}</NuxtLink><br>
                <NuxtLink v-if="item.owner" :to="`/admin/users/${item.owner.id}`" class="adm-muted">{{ item.owner.name }}</NuxtLink>
              </template>
              <span v-else class="adm-muted">—</span>
            </td>
            <td class="num">{{ item.cpu ?? '—' }}</td>
            <td class="num">{{ item.memory ?? '—' }}</td>
            <td class="nowrap">{{ item.createdAt ? adminAgo(item.createdAt) : '—' }}</td>
            <td class="actions">
              <button v-if="item.kind === 'service'" type="button" class="btn btn-small" :disabled="busy" @click="pending_ = { name: item.name, verb: 'restart', kind: item.kind, orphan: item.orphan }">Restart</button>
              <button v-if="item.state === 'running' && item.kind !== 'shell'" type="button" class="btn btn-small" :disabled="busy" @click="pending_ = { name: item.name, verb: 'stop', kind: item.kind, orphan: item.orphan }">Stop</button>
              <button type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="pending_ = { name: item.name, verb: item.kind === 'build' ? 'kill' : 'remove', kind: item.kind, orphan: item.orphan }">{{ item.kind === 'build' ? 'Kill' : item.kind === 'shell' ? 'Close' : 'Remove' }}</button>
            </td>
          </tr>
          <tr v-if="data && !visible.length"><td colspan="8" class="adm-empty">No container.</td></tr>
        </tbody>
      </table>
    </div>

    <ConfirmDialog
      :open="pending_ !== null"
      :title="pending_ ? `${pending_.verb[0].toUpperCase()}${pending_.verb.slice(1)} ${pending_.name}` : ''"
      :message="pending_?.kind === 'service' && !pending_.orphan && pending_.verb !== 'restart' ? 'The project is live: the worker starts this container again within 30 seconds. To keep it offline, suspend the project instead.' : pending_?.kind === 'shell' ? 'The shell session and its public links close.' : 'The container is stopped immediately.'"
      :confirm-label="pending_?.verb === 'restart' ? 'Restart' : 'Confirm'"
      :danger="pending_?.verb !== 'restart'"
      :busy="busy"
      @cancel="pending_ = null"
      @confirm="confirm"
    />
  </div>
</template>
