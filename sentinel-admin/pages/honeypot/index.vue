<script setup lang="ts">
useHead({ title: 'Honeypot · Sentinel' })
const route = useRoute()
const status = ref('all')
const search = ref(String(route.query.q ?? ''))
const page = ref(1)
const query = computed(() => ({ status: status.value, q: search.value, page: page.value }))
const { data, refresh, pending } = await useFetch<any>('/api/honeypot/sessions', { key: 'honeypot-sessions', query })

let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => { if (!document.hidden) refresh() }, 15_000) })
onBeforeUnmount(() => clearInterval(timer))
watch([status, search], () => { page.value = 1 })
</script>

<template>
  <div>
    <header style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:16px;">
      <div>
        <h2>Honeypot</h2>
        <p class="sub">Every connection to the fake SSH shell on port 22, and the full transcript of what was typed: nothing real ever ran, this port has no legitimate use at all.</p>
      </div>
      <button type="button" class="btn" :disabled="pending" @click="refresh()">Refresh</button>
    </header>

    <section v-if="data" class="grid kpis" style="grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:16px;">
      <div class="card kpi"><span class="label">Last 24 h</span><span class="v">{{ data.summary.last24h }}</span></div>
      <div class="card kpi"><span class="label">Live right now</span><span class="v" :style="{ color: data.summary.active ? 'var(--warn)' : '' }">{{ data.summary.active }}</span></div>
      <div class="card kpi"><span class="label">Distinct addresses (24 h)</span><span class="v">{{ data.summary.distinctIpsLast24h }}</span></div>
    </section>

    <section class="card" style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-bottom:16px;">
      <label style="font-size:12px;color:var(--muted);">State<br><select v-model="status" class="select"><option value="all">All</option><option value="active">Still connected</option><option value="ended">Ended</option></select></label>
      <label style="font-size:12px;color:var(--muted);flex:1;min-width:220px;">Search<br><input v-model="search" class="input" style="width:100%;" placeholder="Address, user, or a command typed…" maxlength="100"></label>
    </section>

    <div v-if="data" class="card" style="padding:0;overflow-x:auto;">
      <table class="table">
        <thead><tr><th>Address</th><th>Client</th><th>User</th><th>Password tried</th><th>Started</th><th>Duration</th><th>Commands</th><th>State</th><th /></tr></thead>
        <tbody>
          <tr v-for="s in data.items" :key="s.id">
            <td class="mono">{{ s.ip }}</td>
            <td class="muted-text" style="font-size:12px;">{{ s.clientBanner || '—' }}</td>
            <td class="mono">{{ s.user || '—' }}</td>
            <td class="mono" style="font-size:12px;">{{ s.passwords[s.passwords.length - 1] ?? '—' }}<span v-if="s.passwords.length > 1" class="muted-text"> (+{{ s.passwords.length - 1 }})</span></td>
            <td>{{ fmtDate(s.startedAt) }}</td>
            <td>{{ s.endedAt ? span(new Date(s.endedAt).getTime() - new Date(s.startedAt).getTime()) : span(Date.now() - new Date(s.startedAt).getTime()) }}</td>
            <td>{{ s.commandCount }}</td>
            <td><Pill :tone="s.status === 'active' ? 'warn' : 'muted'" :label="s.status === 'active' ? 'Live' : 'Ended'" /></td>
            <td><NuxtLink :to="`/honeypot/${s.id}`" class="btn" style="padding:3px 8px;">Transcript</NuxtLink></td>
          </tr>
          <tr v-if="!data.items.length"><td colspan="9" class="muted-text" style="text-align:center;">No session matches.</td></tr>
        </tbody>
      </table>
    </div>

    <div v-if="data && data.total > data.pageSize" style="display:flex;justify-content:center;gap:10px;align-items:center;margin-top:16px;">
      <button type="button" class="btn" :disabled="page <= 1" @click="page--">Previous</button>
      <span class="muted-text" style="font-size:12.5px;">Page {{ page }} / {{ Math.ceil(data.total / data.pageSize) }} · {{ data.total }} total</span>
      <button type="button" class="btn" :disabled="page >= Math.ceil(data.total / data.pageSize)" @click="page++">Next</button>
    </div>
  </div>
</template>
