<script setup lang="ts">
useHead({ title: 'Shells · Administration · Deplay' })

const { data, refresh, error } = await useFetch<any>('/api/admin/shells', { key: 'admin-shells' })
const { run, busy } = useAdminAction()

let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => refresh(), 6000) })
onBeforeUnmount(() => { if (timer) clearInterval(timer) })

type Pending = { type: 'kill', projectId: string, name: string } | { type: 'link', slug: string } | { type: 'unban', ip: string } | null
const pending = ref<Pending>(null)
const banIp = ref('')
const banMinutes = ref(60)
const banOpen = ref(false)

async function confirm() {
  const target = pending.value
  if (!target) return
  let result: unknown = null
  if (target.type === 'kill') result = await run('/api/admin/shells/kill', { body: { projectId: target.projectId }, success: 'Shell closed.' })
  else if (target.type === 'link') result = await run('/api/admin/shells/stop-link', { body: { slug: target.slug }, success: 'Link closed.' })
  else result = await run('/api/admin/shells/ip', { body: { ip: target.ip, action: 'unban' }, success: 'Address unblocked.' })
  pending.value = null
  if (result) await refresh()
}

async function ban() {
  const result = await run('/api/admin/shells/ip', { body: { ip: banIp.value.trim(), action: 'ban', minutes: banMinutes.value }, success: 'Address blocked.' })
  banOpen.value = false
  if (result) await refresh()
}

const title = computed(() => (pending.value?.type === 'kill' ? `Close the shell of ${pending.value.name}` : pending.value?.type === 'link' ? 'Close this public link' : 'Unblock this address'))
</script>

<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h2>Shells</h2>
        <p class="adm-sub">Open terminals, their public links and blocked addresses.</p>
      </div>
      <div class="adm-actions"><button type="button" class="btn btn-small" @click="banIp = ''; banOpen = true"><AppIcon name="ban" :size="13" /> Block an address…</button></div>
    </header>

    <div v-if="data && !data.alive" class="adm-banner danger" role="alert"><AppIcon name="alert" :size="15" /><span>The shell server is not reporting. Terminals and public links are down.</span></div>
    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <section class="adm-grid" v-if="data">
      <div class="adm-card adm-kpi"><span class="label">Open sessions</span><span class="v">{{ data.sessions.length }}<small class="adm-muted"> / {{ data.maxSessions ?? '—' }}</small></span><span class="s">{{ data.starting }} starting</span></div>
      <div class="adm-card adm-kpi"><span class="label">Public links</span><span class="v">{{ data.sessions.reduce((sum: number, session: any) => sum + session.links.length, 0) }}</span><span class="s">active now</span></div>
      <div class="adm-card adm-kpi"><span class="label">Tickets (24 h)</span><span class="v">{{ data.tickets24h }}</span><span class="s">shell connections requested</span></div>
      <div class="adm-card adm-kpi"><span class="label">Blocked addresses</span><span class="v">{{ data.bannedIps.length }}</span><span class="s">temporary</span></div>
    </section>

    <section class="adm-card" v-if="data">
      <h3>Sessions</h3>
      <div v-if="data.sessions.length" class="adm-scroll">
        <table class="adm-table">
          <thead><tr><th>Project</th><th>Owner</th><th class="num">Tabs</th><th>Open since</th><th>Last input</th><th>Public links</th><th /></tr></thead>
          <tbody>
            <tr v-for="session in data.sessions" :key="session.projectId">
              <td><NuxtLink :to="`/admin/projects/${session.projectId}`" class="adm-link">{{ session.projectName }}</NuxtLink></td>
              <td><NuxtLink :to="`/admin/users/${session.owner.id}`" class="adm-link">{{ session.owner.name }}</NuxtLink></td>
              <td class="num">{{ session.tabs }}</td>
              <td class="nowrap">{{ adminAgo(session.startedAt) }}</td>
              <td class="nowrap">{{ adminAgo(session.lastInputAt) }}</td>
              <td>
                <div v-for="link in session.links" :key="link.slug" class="link-row">
                  <a :href="link.url" target="_blank" rel="noopener" class="adm-link adm-mono">{{ link.url.replace('https://', '') }}</a>
                  <span class="adm-muted">:{{ link.port }}{{ link.warning ? '' : ' · no warning page' }}{{ link.expiresAt ? ` · ends ${adminAgo(link.expiresAt)}` : '' }}</span>
                  <button type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="pending = { type: 'link', slug: link.slug }">Close</button>
                </div>
                <span v-if="!session.links.length" class="adm-muted">—</span>
              </td>
              <td class="actions"><button type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="pending = { type: 'kill', projectId: session.projectId, name: session.projectName }">Close shell</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="adm-muted">No shell is open.</p>
    </section>

    <section class="adm-card" v-if="data">
      <h3>Blocked addresses</h3>
      <div v-if="data.bannedIps.length" class="adm-scroll">
        <table class="adm-table">
          <thead><tr><th>Address</th><th>Blocked until</th><th>By</th><th /></tr></thead>
          <tbody>
            <tr v-for="item in data.bannedIps" :key="item.ip">
              <td class="adm-mono">{{ item.ip }}</td>
              <td class="nowrap">{{ adminDate(item.until) }} ({{ adminAgo(item.until) }})</td>
              <td>{{ item.manual ? 'An administrator' : 'Automatic (invalid tickets)' }}</td>
              <td class="actions"><button type="button" class="btn btn-small" :disabled="busy" @click="pending = { type: 'unban', ip: item.ip }">Unblock</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="adm-muted">None. Addresses are blocked for 5 minutes after repeated invalid tickets.</p>
      <p v-if="data.openByIp.length" class="adm-muted" style="margin-top: 10px; font-size: 12.5px">Connections now: {{ data.openByIp.map((item: any) => `${item.ip} (${item.open})`).join(', ') }}</p>
    </section>

    <ConfirmDialog :open="pending !== null" :title="title" confirm-label="Confirm" :danger="pending?.type !== 'unban'" :busy="busy" @cancel="pending = null" @confirm="confirm" />
    <ConfirmDialog :open="banOpen" title="Block an address" message="The shell server refuses every connection from this address for the chosen time." confirm-label="Block" danger :busy="busy" @cancel="banOpen = false" @confirm="ban">
      <div class="adm-form-grid">
        <div class="adm-field"><label for="ip">IP address</label><input id="ip" v-model="banIp" class="adm-input" placeholder="203.0.113.7" autocomplete="off"></div>
        <div class="adm-field"><label for="mins">Minutes</label><input id="mins" v-model.number="banMinutes" class="adm-input" type="number" min="1" max="10080"></div>
      </div>
    </ConfirmDialog>
  </div>
</template>

<style scoped>
.link-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 2px 0;
}
</style>
