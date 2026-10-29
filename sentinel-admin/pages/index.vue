<script setup lang="ts">
useHead({ title: 'Overview · Sentinel' })
const { data, refresh, pending } = await useFetch<any>('/api/overview', { key: 'overview' })
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => { if (!document.hidden) refresh() }, 20_000) })
onBeforeUnmount(() => clearInterval(timer))

const peak = computed(() => Math.max(1, ...(data.value?.postureHistory ?? []).map((p: any) => p.ok + p.warn + p.fail)))
const serious = computed(() => (data.value?.counts.critical ?? 0) + (data.value?.counts.high ?? 0))
</script>

<template>
  <div v-if="data">
    <header style="margin-bottom:18px;">
      <h2>Overview</h2>
      <p class="sub">Independent security monitoring for the whole server, not only Deplay. Read-only here on the state of the server: nothing on this site can run a command on the VPS.</p>
    </header>

    <div v-if="!data.sentinel.installed" class="banner warn">The server sentinel has not written anything yet (not installed, or just started).</div>
    <div v-else-if="!data.sentinel.alive" class="banner danger">The server sentinel is silent{{ data.sentinel.lastSeen ? ` (last seen ${ago(data.sentinel.lastSeen)})` : '' }}. Nothing on the host is being watched.</div>
    <div v-if="data.honeypotService.installed && !data.honeypotService.alive" class="banner danger">The honeypot process is silent{{ data.honeypotService.lastSeen ? ` (last seen ${ago(data.honeypotService.lastSeen)})` : '' }}. Check it has not crashed.</div>

    <section class="grid kpis" style="margin-bottom:16px;">
      <div class="card kpi"><span class="label">Critical</span><span class="v" :style="{ color: data.counts.critical ? 'var(--danger)' : '' }">{{ data.counts.critical }}</span></div>
      <div class="card kpi"><span class="label">High</span><span class="v" :style="{ color: data.counts.high ? 'var(--danger)' : '' }">{{ data.counts.high }}</span></div>
      <div class="card kpi"><span class="label">Medium</span><span class="v" :style="{ color: data.counts.medium ? 'var(--warn)' : '' }">{{ data.counts.medium }}</span></div>
      <div class="card kpi"><span class="label">Open (24 h)</span><span class="v">{{ data.lastDayEvents }}</span></div>
      <div class="card kpi"><span class="label">Honeypot sessions (24 h)</span><span class="v">{{ data.honeypot.last24h }}</span></div>
    </section>

    <section class="grid" style="grid-template-columns:1fr 1fr;margin-bottom:16px;">
      <div class="card">
        <h3>Sentinel (server)</h3>
        <p style="margin:0 0 4px;"><Pill :tone="data.sentinel.alive ? 'ok' : 'danger'" :label="data.sentinel.alive ? 'Running' : data.sentinel.installed ? 'Silent' : 'Absent'" /></p>
        <p class="muted-text" style="font-size:12.5px;">Last seen {{ ago(data.sentinel.lastSeen) }}{{ data.sentinel.host ? ` · ${data.sentinel.host}` : '' }}</p>
        <p v-if="data.sentinel.failing?.length" class="muted-text" style="font-size:12px;color:var(--warn);">Failing checks: {{ data.sentinel.failing.join(' · ') }}</p>
      </div>
      <div class="card">
        <h3>Honeypot (fake SSH shell)</h3>
        <p style="margin:0 0 4px;"><Pill :tone="data.honeypotService.alive ? 'ok' : 'danger'" :label="data.honeypotService.alive ? 'Running' : data.honeypotService.installed ? 'Silent' : 'Absent'" /> <span v-if="data.honeypotService.activeNow" class="muted-text" style="font-size:12.5px;">· {{ data.honeypotService.activeNow }} live right now</span></p>
        <p class="muted-text" style="font-size:12.5px;">Last seen {{ ago(data.honeypotService.lastSeen) }}{{ data.honeypotService.counters ? ` · ${data.honeypotService.counters.connects} connects, ${data.honeypotService.counters.logins} logins, ${data.honeypotService.counters.commands} commands since start` : '' }}</p>
      </div>
    </section>

    <section class="card" style="margin-bottom:16px;">
      <h3>Hardening trend</h3>
      <div v-if="data.postureHistory.length" style="display:flex;align-items:end;gap:3px;height:70px;">
        <div v-for="(p, i) in data.postureHistory" :key="i" style="flex:1;display:flex;flex-direction:column-reverse;height:100%;" :title="`${fmtDate(p.at)}: ${p.fail} failing, ${p.warn} warning, ${p.ok} ok`">
          <i :style="{ display: 'block', background: 'var(--danger)', height: `${(p.fail / peak) * 100}%` }" />
          <i :style="{ display: 'block', background: 'var(--warn)', height: `${(p.warn / peak) * 100}%` }" />
          <i :style="{ display: 'block', background: 'var(--ok)', height: `${(p.ok / peak) * 100}%` }" />
        </div>
      </div>
      <p v-else class="muted-text">No history yet.</p>
      <p v-if="data.posture" class="muted-text" style="font-size:12.5px;margin-top:8px;">Now: {{ data.posture.fail }} failing, {{ data.posture.warnings }} warnings, {{ data.posture.ok }} ok · checked {{ ago(data.posture.at) }} — <NuxtLink to="/posture" class="adm-link">details</NuxtLink></p>
    </section>

    <section class="grid" style="grid-template-columns:1fr 1fr;">
      <div class="card">
        <h3>Latest honeypot sessions</h3>
        <table class="table">
          <thead><tr><th>Address</th><th>Started</th><th>Commands</th><th /></tr></thead>
          <tbody>
            <tr v-for="s in data.honeypot.recent" :key="s.id">
              <td class="mono">{{ s.ip }}</td>
              <td>{{ ago(s.startedAt) }}</td>
              <td>{{ s.commandCount }}</td>
              <td><NuxtLink :to="`/honeypot/${s.id}`" class="btn" style="padding:3px 8px;">View</NuxtLink></td>
            </tr>
            <tr v-if="!data.honeypot.recent.length"><td colspan="4" class="muted-text">No session yet.</td></tr>
          </tbody>
        </table>
      </div>
      <div class="card">
        <h3>Recent actions</h3>
        <table class="table">
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>What</th></tr></thead>
          <tbody>
            <tr v-for="a in data.recentActions" :key="a.id">
              <td>{{ ago(a.at) }}</td>
              <td>{{ a.by }}</td>
              <td>{{ a.action }}</td>
              <td class="muted-text">{{ a.detail }}</td>
            </tr>
            <tr v-if="!data.recentActions.length"><td colspan="4" class="muted-text">No action taken yet.</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
  <p v-else-if="pending" class="muted-text">Loading…</p>
</template>
