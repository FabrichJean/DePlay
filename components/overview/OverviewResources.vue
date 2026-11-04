<script setup lang="ts">
import type { OverviewResponse } from '~/types/overview'
import type { WorkspaceUsage } from '~/types/project'

// Ce que le compte consomme par rapport à ses limites : stockage, services, shells, buckets, domaines
const props = withDefaults(defineProps<{ quotas: OverviewResponse['quotas'] | null, usage: WorkspaceUsage | null, storage?: boolean }>(), { storage: true })

const rows = computed(() => {
  const list: { key: string, label: string, used: string, of: string, percent: number | null, to: string }[] = []
  const storage = props.usage?.items.find((item) => item.label === 'Storage') ?? props.usage?.items[0]
  if (props.storage && props.usage) list.push({ key: 'storage', label: 'Storage', used: storage?.value ?? '—', of: '', percent: props.usage.usedPercent, to: '/usage' })
  if (props.quotas) {
    const q = props.quotas
    list.push(
      { key: 'services', label: 'Web services', used: String(q.webServices.used), of: `/ ${q.webServices.max}`, percent: pct(q.webServices), to: '/webservices' },
      { key: 'shells', label: 'Shells', used: String(q.shells.used), of: `/ ${q.shells.max}`, percent: pct(q.shells), to: '/shells' },
      { key: 'buckets', label: 'Buckets', used: String(q.buckets.used), of: `/ ${q.buckets.max}`, percent: pct(q.buckets), to: '/buckets' },
      { key: 'domains', label: 'Custom domains', used: String(q.domains.used), of: `/ ${q.domains.max}`, percent: pct(q.domains), to: '/websites' },
    )
  }
  return list
})

function pct(quota: { used: number, max: number }) {
  return quota.max ? Math.min(100, Math.round((quota.used / quota.max) * 100)) : null
}
function level(percent: number | null) {
  return percent === null ? '' : percent >= 90 ? 'bad' : percent >= 75 ? 'warn' : ''
}
</script>

<template>
  <section class="card ov-panel">
    <header class="head"><p class="label">{{ $t(storage ? 'Resources' : 'Limits') }}</p></header>
    <ul v-if="rows.length" class="list">
      <li v-for="row in rows" :key="row.key">
        <NuxtLink :to="row.to" class="row">
          <span class="top">
            <span class="name">{{ $t(row.label) }}</span>
            <span class="val"><strong>{{ row.used }}</strong> <small>{{ row.of || (row.percent !== null ? `· ${row.percent}%` : '') }}</small></span>
          </span>
          <span v-if="row.percent !== null" class="track" :class="level(row.percent)"><span :style="{ width: `${Math.max(row.percent > 0 ? 2 : 0, row.percent)}%` }" /></span>
        </NuxtLink>
      </li>
    </ul>
    <p v-else class="empty">{{ $t('Loading…') }}</p>
  </section>
</template>

<style scoped>
.ov-panel { display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; min-width: 0; }
.list { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 14px; }
.row { display: flex; flex-direction: column; gap: 7px; }
.top { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; font-size: 13px; }
.name { color: var(--muted); }
.row:hover .name { color: var(--text); }
.val strong { font-weight: 600; }
.val small { color: var(--subtle); font-family: var(--font-mono); font-size: 11.5px; }
.track { height: 5px; border-radius: 3px; background: var(--border); overflow: hidden; }
.track span { display: block; height: 100%; border-radius: 3px; background: var(--primary); }
.track.warn span { background: var(--warn); }
.track.bad span { background: var(--danger); }
.empty { font-size: 13px; color: var(--muted); }
</style>
