<script setup lang="ts">
import type { Project } from '~/types/project'

interface Uptime {
  monitored: boolean
  state: 'up' | 'down' | 'unknown'
  lastCheckAt: string | null
  lastStatus: number | null
  lastLatencyMs: number | null
  lastError: string
  downSince: string | null
  uptimePercent: number | null
  avgLatencyMs: number | null
  checks: number
  bars: { hour: string, checks: number, failures: number, avgMs: number | null }[]
}

const props = defineProps<{ project: Project }>()
const { data, refresh } = await useFetch<Uptime>(`/api/projects/${props.project.id}/uptime`, { key: `uptime:${props.project.id}` })

let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => refresh(), 30_000) })
onBeforeUnmount(() => { if (timer) clearInterval(timer) })

const barClass = (bar: { checks: number, failures: number }) => (!bar.checks ? '' : bar.failures === 0 ? 'ok' : bar.failures >= bar.checks / 2 ? 'bad' : 'warn')
const barTitle = (bar: { hour: string, checks: number, failures: number, avgMs: number | null }) =>
  `${new Date(bar.hour).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })} · ${bar.checks ? `${bar.checks - bar.failures}/${bar.checks} checks ok${bar.avgMs !== null ? `, ${bar.avgMs} ms` : ''}` : 'no data'}`
</script>

<template>
  <div class="pp-body">
    <div class="pp-head">
      <div>
        <h3>{{ $t('Uptime') }}</h3>
        <p class="pp-muted">{{ $t('Deplay requests your address every minute. After 3 failures in a row it counts as down, and you can be notified in') }} <NuxtLink to="/settings?tab=notifications" class="link">{{ $t('Settings') }}</NuxtLink>.</p>
      </div>
      <span v-if="data" class="pp-chip" :class="{ on: data.state === 'up', bad: data.state === 'down' }">
        {{ $t(data.state === 'up' ? 'Up' : data.state === 'down' ? 'Down' : 'Not checked yet') }}
      </span>
    </div>

    <p v-if="data && !data.monitored" class="pp-note">{{ $t('The project is not live, so it is not being checked.') }}</p>

    <template v-if="data">
      <p v-if="data.state === 'down'" class="pp-note bad" role="alert">
        {{ $t('Not answering since {0}', [adminAgo(data.downSince)]) }}{{ data.lastError ? ` (${data.lastError})` : '' }}.
      </p>

      <div class="pp-stats">
        <div class="pp-stat"><span>{{ $t('Availability, 24 h') }}</span><b>{{ data.uptimePercent === null ? '—' : `${data.uptimePercent}%` }}</b></div>
        <div class="pp-stat"><span>{{ $t('Average response') }}</span><b>{{ data.avgLatencyMs === null ? '—' : `${data.avgLatencyMs} ms` }}</b></div>
        <div class="pp-stat"><span>{{ $t('Last check') }}</span><b>{{ data.lastCheckAt ? adminAgo(data.lastCheckAt) : '—' }}</b></div>
      </div>

      <div>
        <div class="pp-bars" role="img" :aria-label="`Availability by hour over the last 24 hours: ${data.uptimePercent ?? 'no data'}%`">
          <i v-for="bar in data.bars" :key="bar.hour" :class="barClass(bar)" :title="barTitle(bar)" :style="{ height: bar.checks ? '100%' : '12%' }" />
        </div>
        <p class="pp-sub scale"><span>{{ $t('24 h ago') }}</span><span>{{ $t('now') }}</span></p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.scale {
  display: flex;
  justify-content: space-between;
  margin-top: 6px;
}

.link {
  color: var(--primary);
}
</style>
