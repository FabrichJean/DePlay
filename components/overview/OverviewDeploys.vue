<script setup lang="ts">
import type { OverviewDay, OverviewResponse } from '~/types/overview'

// Déploiements par jour sur 14 jours : réussis et échoués ; survol = détail du jour
const props = defineProps<{ days: OverviewDay[], deployments: OverviewResponse['deployments'] }>()

const hover = ref<number | null>(null)
const max = computed(() => Math.max(3, ...props.days.map((day) => day.deployed + day.failed)))
const total = computed(() => props.deployments.deployed + props.deployments.failed)

function dayLabel(day: string) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
}
const shown = computed(() => (hover.value === null ? null : props.days[hover.value]))
</script>

<template>
  <section class="card ov-panel">
    <header class="head">
      <div>
        <p class="label">{{ $t('Deployments · 14 days') }}</p>
        <p class="big">
          <template v-if="deployments.successPercent !== null">{{ deployments.successPercent }}% <span>{{ $t('succeeded') }}</span></template>
          <template v-else>—</template>
        </p>
      </div>
      <NuxtLink to="/deployments" class="link">{{ $t('All deployments') }}</NuxtLink>
    </header>

    <div class="readout" aria-live="polite">
      <template v-if="shown">
        <strong>{{ dayLabel(shown.day) }}</strong> <span class="muted">{{ $t('UTC') }}</span> {{ $t('· {0} deployed · {1} failed', [shown.deployed, shown.failed]) }}
      </template>
      <span v-else class="muted">{{ total ? `${deployments.deployed} deployed, ${deployments.failed} failed.` : 'No deployment in the last 14 days.' }}</span>
    </div>

    <div class="bars" role="img" :aria-label="$t('Deployments per day over the last 14 days')" @pointerleave="hover = null">
      <div v-for="(day, index) in days" :key="day.day" class="col" :class="{ on: hover === index }" @pointerenter="hover = index" @pointerdown="hover = index">
        <div class="stack">
          <span v-if="day.failed" class="seg bad" :style="{ height: `${(day.failed / max) * 100}%` }" />
          <span v-if="day.deployed" class="seg ok" :style="{ height: `${(day.deployed / max) * 100}%` }" />
          <span v-if="!day.failed && !day.deployed" class="seg none" />
        </div>
        <span class="tick">{{ (days.length - 1 - index) % 3 === 0 ? dayLabel(day.day).replace(/^\w+\s/, '') : '' }}</span>
      </div>
    </div>

    <ul class="legend">
      <li><span class="sw ok" /> {{ $t('Deployed') }}</li>
      <li><span class="sw bad" /> {{ $t('Failed') }}</li>
    </ul>
  </section>
</template>

<style scoped>
.ov-panel { display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; min-width: 0; }
.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.big { margin-top: 6px; font-size: 26px; font-weight: 700; letter-spacing: -0.03em; line-height: 1.1; }
.big span { font-size: 13px; font-weight: 500; color: var(--subtle); letter-spacing: 0; }
.link { font-size: 12px; color: var(--muted); }
.link:hover { color: var(--text); }
.muted { color: var(--muted); }
.readout { min-height: 20px; font-size: 12.5px; }
.bars { display: grid; grid-template-columns: repeat(14, minmax(0, 1fr)); gap: 6px; flex: 1; min-height: 150px; }
.col { display: flex; flex-direction: column; justify-content: flex-end; gap: 6px; min-width: 0; cursor: default; }
.stack { flex: 1; display: flex; flex-direction: column; justify-content: flex-end; gap: 2px; }
.seg { display: block; width: 100%; min-height: 4px; border-radius: 3px; }
.seg.ok { background: var(--ok); }
.seg.bad { background: var(--danger); }
.seg.none { height: 2px; min-height: 2px; background: var(--border); }
.col.on .seg.ok { filter: brightness(1.25); }
.col.on .seg.none { background: var(--border-strong); }
.tick { height: 12px; text-align: center; font-family: var(--font-mono); font-size: 9.5px; color: var(--subtle); white-space: nowrap; overflow: visible; }
.legend { display: flex; gap: 16px; margin: 0; padding: 0; list-style: none; font-size: 12px; color: var(--muted); }
.legend li { display: flex; align-items: center; gap: 6px; }
.sw { width: 8px; height: 8px; border-radius: 2px; }
.sw.ok { background: var(--ok); }
.sw.bad { background: var(--danger); }
</style>
