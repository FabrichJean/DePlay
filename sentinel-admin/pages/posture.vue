<script setup lang="ts">
useHead({ title: 'Hardening · Sentinel' })
const { data, refresh } = await useFetch<any>('/api/posture', { key: 'posture' })
const order: Record<string, number> = { fail: 0, warn: 1, info: 2, ok: 3 }
const sorted = computed(() => [...(data.value?.checks ?? [])].sort((a: any, b: any) => order[a.status] - order[b.status]))
const tone = (s: string) => (s === 'ok' ? 'ok' : s === 'warn' ? 'warn' : s === 'fail' ? 'danger' : 'muted')
const peak = computed(() => Math.max(1, ...(data.value?.history ?? []).map((p: any) => p.ok + p.warn + p.fail)))
</script>

<template>
  <div v-if="data">
    <header style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:16px;">
      <div>
        <h2>Server hardening</h2>
        <p class="sub">The sentinel's own checklist of the server's configuration (SSH, firewall, updates, accounts…), checked once an hour.</p>
      </div>
      <button type="button" class="btn" @click="refresh()">Refresh</button>
    </header>

    <section class="card" style="margin-bottom:16px;">
      <h3>History</h3>
      <div v-if="data.history.length" style="display:flex;align-items:end;gap:3px;height:80px;">
        <div v-for="(p, i) in data.history" :key="i" style="flex:1;display:flex;flex-direction:column-reverse;height:100%;" :title="`${fmtDate(p.at)}: ${p.fail} failing, ${p.warn} warning, ${p.ok} ok`">
          <i :style="{ display: 'block', background: 'var(--danger)', height: `${(p.fail / peak) * 100}%` }" />
          <i :style="{ display: 'block', background: 'var(--warn)', height: `${(p.warn / peak) * 100}%` }" />
          <i :style="{ display: 'block', background: 'var(--ok)', height: `${(p.ok / peak) * 100}%` }" />
        </div>
      </div>
      <p v-else class="muted-text">No history yet: comes from snapshots taken over time.</p>
    </section>

    <section class="card">
      <h3>Current checklist · {{ fmtDate(data.at) }}</h3>
      <ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px;">
        <li v-for="check in sorted" :key="check.id" style="display:flex;gap:12px;align-items:flex-start;">
          <Pill :tone="tone(check.status)" :label="check.status === 'ok' ? 'OK' : check.status === 'fail' ? 'Problem' : check.status === 'warn' ? 'Warning' : 'Note'" />
          <div>
            <p style="font-weight:600;font-size:13px;margin:0;">{{ check.title }}</p>
            <p class="muted-text" style="font-size:12.5px;margin:2px 0 0;">{{ check.detail }} <span v-if="check.fix && check.status !== 'ok'" class="mono">{{ check.fix }}</span></p>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>
