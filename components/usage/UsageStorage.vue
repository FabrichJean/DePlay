<script setup lang="ts">
import type { UsageProject, UsageResponse } from '~/types/usage'
import { isUnlimited } from '~/utils/limits-format.mjs'

// Stockage du compte : ce qui compte sur le quota, par type puis par projet
const props = defineProps<{ storage: UsageResponse['storage'], projects: UsageProject[] }>()

const TYPES: Record<UsageProject['type'], { label: string, color: string }> = {
  website: { label: 'Websites', color: '#3b82f6' },
  webservice: { label: 'Web services', color: '#22d3ee' },
  shell: { label: 'Shells', color: '#a78bfa' },
  bucket: { label: 'Buckets', color: '#f59e0b' },
}

const segments = computed(() => props.storage.byType.filter((item) => item.bytes > 0).map((item) => ({ ...item, ...TYPES[item.type], width: props.storage.quotaBytes ? Math.min(100, (item.bytes / props.storage.quotaBytes) * 100) : 0 })))
const top = computed(() => [...props.projects].filter((project) => project.storageBytes > 0).sort((a, b) => b.storageBytes - a.storageBytes).slice(0, 6))
const biggest = computed(() => top.value[0]?.storageBytes || 1)
const left = computed(() => (isUnlimited(props.storage.quotaBytes) ? props.storage.quotaBytes : Math.max(0, props.storage.quotaBytes - props.storage.usedBytes)))
const level = computed(() => (props.storage.percent >= 90 ? 'bad' : props.storage.percent >= 75 ? 'warn' : ''))
</script>

<template>
  <section class="card ov-panel">
    <header class="head">
      <div>
        <p class="label">{{ $t('Storage') }}</p>
        <p class="big">{{ formatSize(storage.usedBytes) }} <span>{{ $t('of {0}', [formatSize(storage.quotaBytes)]) }}</span></p>
      </div>
      <p class="pct mono" :class="level">{{ storage.percent }}%</p>
    </header>

    <div class="track" role="img" :aria-label="`${storage.percent}% of the storage limit used`">
      <span v-for="segment in segments" :key="segment.type" :style="{ width: `${segment.width}%`, background: segment.color }" :title="`${segment.label}: ${formatSize(segment.bytes)}`" />
    </div>

    <ul class="legend">
      <li v-for="segment in segments" :key="segment.type"><span class="sw" :style="{ background: segment.color }" /> {{ $t(segment.label) }} <span class="mono">{{ formatSize(segment.bytes) }}</span></li>
      <li class="free"><span class="sw" /> {{ $t('Free') }} <span class="mono">{{ formatSize(left) }}</span></li>
    </ul>

    <ol v-if="top.length" class="top">
      <li v-for="project in top" :key="project.id">
        <NuxtLink :to="project.type === 'shell' ? `/shell/${project.id}` : project.type === 'bucket' ? `/buckets/${project.id}` : `/projects/${project.id}`">{{ project.name }}</NuxtLink>
        <span class="bar"><span :style="{ width: `${Math.max(3, (project.storageBytes / biggest) * 100)}%`, background: TYPES[project.type].color }" /></span>
        <span class="mono muted">{{ formatSize(project.storageBytes) }}</span>
      </li>
    </ol>
    <p v-else class="empty">{{ $t('Nothing stored yet.') }}</p>
    <p class="hint">{{ $t('Counted: uploaded sources, the last published version of each project and the files in your buckets.') }}</p>
  </section>
</template>

<style scoped>
.ov-panel { display: flex; flex-direction: column; gap: 14px; padding: 18px 20px; min-width: 0; }
.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.big { margin-top: 6px; font-size: 26px; font-weight: 700; letter-spacing: -0.03em; line-height: 1.1; }
.big span { font-size: 13px; font-weight: 500; color: var(--subtle); letter-spacing: 0; }
.pct { margin: 0; font-size: 13px; color: var(--muted); }
.pct.warn { color: var(--warn); }
.pct.bad { color: var(--danger); }
.mono { font-family: var(--font-mono); }
.muted { color: var(--muted); }
.track { display: flex; height: 10px; border-radius: 5px; background: var(--border); overflow: hidden; gap: 1px; }
.track span { display: block; height: 100%; min-width: 3px; }
.legend { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 0; padding: 0; list-style: none; font-size: 12px; color: var(--muted); }
.legend li { display: flex; align-items: center; gap: 6px; }
.legend .mono { color: var(--subtle); font-size: 11px; }
.sw { width: 8px; height: 8px; border-radius: 2px; background: var(--border-strong); }
.top { margin: 0; padding: 12px 0 0; border-top: 1px solid var(--border); list-style: none; display: flex; flex-direction: column; gap: 9px; }
.top li { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) 72px; align-items: center; gap: 12px; font-size: 13px; }
.top a { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.top a:hover { color: var(--primary); }
.top .mono { font-size: 11.5px; text-align: right; }
.bar { height: 4px; border-radius: 2px; background: var(--border); overflow: hidden; }
.bar span { display: block; height: 100%; border-radius: 2px; }
.empty { font-size: 13px; color: var(--muted); }
.hint { font-size: 11.5px; color: var(--subtle); }
@media (max-width: 560px) { .top li { grid-template-columns: minmax(0, 1fr) 72px; } .bar { display: none; } }
</style>
