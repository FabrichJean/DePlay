<script setup lang="ts">
import type { OverviewDay, OverviewResponse } from '~/types/overview'

// Trafic des sites et services sur 14 jours (journaux nginx), visites ou requêtes ; survol = détail du jour
const props = defineProps<{ days: OverviewDay[], traffic: OverviewResponse['traffic'] }>()

const metric = ref<'visits' | 'requests'>('visits')
const hover = ref<number | null>(null)

const W = 600
const H = 180
const TOP = 12
const BOTTOM = 24

const values = computed(() => props.days.map((day) => day[metric.value]))
const total = computed(() => values.value.reduce((sum, value) => sum + value, 0))
const ceiling = computed(() => {
  const max = Math.max(...values.value, 0)
  if (max <= 4) return 4
  const magnitude = 10 ** Math.floor(Math.log10(max))
  return Math.ceil(max / magnitude) * magnitude
})
const plot = H - TOP - BOTTOM
const step = computed(() => W / Math.max(props.days.length - 1, 1))
const points = computed(() => values.value.map((value, index) => ({ x: index * step.value, y: TOP + plot - (value / ceiling.value) * plot })))
const line = computed(() => points.value.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' '))
const area = computed(() => `${line.value} L${W},${H - BOTTOM} L0,${H - BOTTOM} Z`)
const ticks = computed(() => [0, 1, 2, 3, 4].map((index) => ({ value: Math.round((ceiling.value / 4) * index), y: TOP + plot - (index / 4) * plot })))

function dayLabel(day: string) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

const shown = computed(() => (hover.value === null ? null : props.days[hover.value]))
const errorRate = computed(() => (props.traffic.requests ? (props.traffic.errors / props.traffic.requests) * 100 : 0))

function size(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`
}

function onMove(event: PointerEvent) {
  const box = (event.currentTarget as SVGElement).getBoundingClientRect()
  const ratio = (event.clientX - box.left) / box.width
  hover.value = Math.min(props.days.length - 1, Math.max(0, Math.round(ratio * (props.days.length - 1))))
}
</script>

<template>
  <section class="card ov-panel">
    <header class="head">
      <div>
        <p class="label">{{ $t('Traffic · 14 days') }}</p>
        <p class="big">{{ total.toLocaleString() }} <span>{{ metric }}</span></p>
      </div>
      <div class="seg" role="tablist" :aria-label="$t('Metric')">
        <button type="button" role="tab" :aria-selected="metric === 'visits'" :class="{ on: metric === 'visits' }" @click="metric = 'visits'">{{ $t('Visits') }}</button>
        <button type="button" role="tab" :aria-selected="metric === 'requests'" :class="{ on: metric === 'requests' }" @click="metric = 'requests'">{{ $t('Requests') }}</button>
      </div>
    </header>

    <div class="readout" aria-live="polite">
      <template v-if="shown">
        <strong>{{ dayLabel(shown.day) }}</strong> <span class="muted">{{ $t('UTC') }}</span> {{ $t('· {0} visits · {1} requests', [shown.visits.toLocaleString(), shown.requests.toLocaleString()]) }}
      </template>
      <span v-else class="muted">{{ $t('Hover the chart for a day. Days are counted in UTC.') }}</span>
    </div>

    <svg
      v-if="traffic.requests > 0"
      :viewBox="`-34 0 ${W + 34} ${H}`"
      class="chart"
      role="img"
      :aria-label="`${metric} per day over the last 14 days`"
      @pointermove="onMove"
      @pointerleave="hover = null"
    >
      <g v-for="tick in ticks" :key="tick.y">
        <line :x1="0" :x2="W" :y1="tick.y" :y2="tick.y" class="grid" />
        <text :x="-8" :y="tick.y + 3.5" class="axis" text-anchor="end">{{ tick.value }}</text>
      </g>
      <path :d="area" class="area" />
      <path :d="line" class="line" />
      <template v-if="hover !== null">
        <line :x1="points[hover].x" :x2="points[hover].x" :y1="TOP" :y2="H - BOTTOM" class="cursor" />
        <circle :cx="points[hover].x" :cy="points[hover].y" r="4" class="dot" />
      </template>
      <g v-for="(day, index) in days" :key="day.day">
        <text v-if="(days.length - 1 - index) % 3 === 0" :x="index * step" :y="H - 6" class="axis" :text-anchor="index === 0 ? 'start' : index === days.length - 1 ? 'end' : 'middle'">{{ dayLabel(day.day) }}</text>
      </g>
    </svg>
    <p v-else class="empty">{{ $t('No traffic recorded yet. Visits appear here once a published site or service receives requests.') }}</p>

    <dl class="facts">
      <div><dt>{{ $t('Requests') }}</dt><dd>{{ traffic.requests.toLocaleString() }}</dd></div>
      <div><dt>{{ $t('Server errors (5xx)') }}</dt><dd :class="{ bad: traffic.errors > 0 }">{{ traffic.errors.toLocaleString() }} <small v-if="traffic.requests">{{ errorRate < 10 ? errorRate.toFixed(1) : Math.round(errorRate) }}%</small></dd></div>
      <div><dt>{{ $t('Data sent') }}</dt><dd>{{ size(traffic.bytes) }}</dd></div>
    </dl>

    <ol v-if="traffic.top.length" class="top">
      <li v-for="entry in traffic.top" :key="entry.id">
        <NuxtLink :to="`/projects/${entry.id}`">{{ entry.name }}</NuxtLink>
        <span class="bar"><span :style="{ width: `${traffic.top[0].requests ? Math.max(4, (entry.requests / traffic.top[0].requests) * 100) : 0}%` }" /></span>
        <span class="mono muted">{{ $t('{0} visits', [entry.visits.toLocaleString()]) }}</span>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.ov-panel { display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; min-width: 0; }
.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.big { margin-top: 6px; font-size: 26px; font-weight: 700; letter-spacing: -0.03em; line-height: 1.1; }
.big span { font-size: 13px; font-weight: 500; color: var(--subtle); letter-spacing: 0; }
.muted { color: var(--muted); }
.mono { font-family: var(--font-mono); font-size: 11.5px; }
.seg { display: inline-flex; padding: 2px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg); }
.seg button { height: 26px; padding: 0 10px; border: 0; border-radius: 4px; background: transparent; color: var(--muted); font: inherit; font-size: 12px; cursor: pointer; }
.seg button.on { background: var(--card-hover); color: var(--text); box-shadow: inset 0 0 0 1px var(--border-strong); }
.readout { min-height: 20px; font-size: 12.5px; }
.chart { width: 100%; height: auto; display: block; touch-action: pan-y; cursor: crosshair; }
.grid { stroke: var(--border); stroke-width: 1; }
.axis { fill: var(--subtle); font-family: var(--font-mono); font-size: 10px; }
.area { fill: rgba(59, 130, 246, 0.12); }
.line { fill: none; stroke: var(--primary); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.cursor { stroke: var(--border-strong); stroke-dasharray: 3 3; }
.dot { fill: var(--primary); stroke: var(--card); stroke-width: 2; }
.empty { padding: 28px 0; font-size: 13px; color: var(--muted); }
.facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 0; padding-top: 12px; border-top: 1px solid var(--border); }
.facts dt { font-family: var(--font-mono); font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--subtle); }
.facts dd { margin: 4px 0 0; font-size: 16px; font-weight: 600; }
.facts dd small { font-size: 11.5px; font-weight: 500; color: var(--subtle); }
.facts dd.bad { color: var(--danger); }
.top { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; }
.top li { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) auto; align-items: center; gap: 12px; font-size: 13px; }
.top a { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.top a:hover { color: var(--primary); }
.bar { height: 4px; border-radius: 2px; background: var(--border); overflow: hidden; }
.bar span { display: block; height: 100%; background: var(--primary); border-radius: 2px; }
@media (max-width: 560px) { .facts { grid-template-columns: repeat(2, minmax(0, 1fr)); } .top li { grid-template-columns: minmax(0, 1fr) auto; } .bar { display: none; } }
</style>
