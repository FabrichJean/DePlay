<script setup lang="ts">
import type { OverviewResponse } from '~/types/overview'

// Disponibilité des sites et services en ligne : une vérification par minute depuis le serveur, 24 heures en barres
defineProps<{ health: OverviewResponse['health'] }>()

function tone(ratio: number | null) {
  if (ratio === null) return 'none'
  return ratio === 0 ? 'ok' : ratio < 0.5 ? 'warn' : 'bad'
}
function since(iso: string | null) {
  if (!iso) return ''
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000))
  if (minutes < 60) return `${minutes} min`
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h`
  return `${Math.floor(minutes / 1440)} d`
}
</script>

<template>
  <section class="card ov-panel">
    <header class="head">
      <div>
        <p class="label">{{ $t('Uptime · 24 hours') }}</p>
        <p class="big">
          <template v-if="health.uptimePercent !== null">{{ health.uptimePercent }}%</template>
          <template v-else>—</template>
          <span v-if="health.avgLatencyMs !== null">{{ $t('avg {0} ms', [health.avgLatencyMs]) }}</span>
        </p>
      </div>
      <p v-if="health.monitored" class="counts mono">
        <span class="ok">{{ $t('{0} up', [health.up]) }}</span>
        <span v-if="health.down" class="bad">{{ $t('{0} down', [health.down]) }}</span>
        <span v-if="health.unknown">{{ $t('{0} pending', [health.unknown]) }}</span>
      </p>
    </header>

    <ul v-if="health.items.length" class="list">
      <li v-for="item in health.items" :key="item.projectId">
        <NuxtLink :to="`/projects/${item.projectId}?panel=uptime`" class="row">
          <span class="state" :class="item.state" :title="item.state" />
          <span class="who">
            <strong>{{ item.name }}</strong>
            <span class="sub mono">
              <template v-if="item.state === 'down'">{{ $t('down for {0}', [since(item.downSince)]) }}<template v-if="item.lastError"> · {{ item.lastError }}</template></template>
              <template v-else-if="item.state === 'unknown'">{{ $t('waiting for the first checks') }}</template>
              <template v-else>{{ item.uptimePercent !== null ? `${item.uptimePercent}%` : '—' }} · {{ item.avgLatencyMs !== null ? `${item.avgLatencyMs} ms` : '—' }}</template>
            </span>
          </span>
          <span class="mini" aria-hidden="true">
            <span v-for="(bar, index) in item.bars" :key="index" :class="tone(bar)" />
          </span>
        </NuxtLink>
      </li>
    </ul>
    <p v-else class="empty">{{ $t('Nothing to monitor yet. A website or web service that is live is checked every minute.') }}</p>
  </section>
</template>

<style scoped>
.ov-panel { display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; min-width: 0; }
.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.big { margin-top: 6px; font-size: 26px; font-weight: 700; letter-spacing: -0.03em; line-height: 1.1; }
.big span { margin-left: 8px; white-space: nowrap; font-size: 13px; font-weight: 500; color: var(--subtle); letter-spacing: 0; }
.counts { display: flex; gap: 10px; margin: 0; font-size: 11.5px; color: var(--muted); }
.counts .ok { color: var(--ok); }
.counts .bad { color: var(--danger); }
.mono { font-family: var(--font-mono); }
.list { margin: 0; padding: 0; list-style: none; border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; }
.list li + li { border-top: 1px solid var(--border); }
.row { display: grid; grid-template-columns: 8px minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 10px 14px; transition: background 0.12s; }
.row:hover { background: var(--card-hover); }
.state { width: 8px; height: 8px; border-radius: 50%; background: var(--subtle); }
.state.up { background: var(--ok); box-shadow: 0 0 8px rgba(34, 199, 138, 0.5); }
.state.down { background: var(--danger); box-shadow: 0 0 8px rgba(248, 113, 113, 0.5); }
.who { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.who strong { font-size: 13.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sub { font-size: 11px; color: var(--subtle); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mini { display: flex; align-items: flex-end; gap: 2px; height: 22px; }
.mini span { width: 4px; height: 100%; border-radius: 1.5px; background: var(--border-strong); }
.mini .ok { background: var(--ok); }
.mini .warn { background: var(--warn); }
.mini .bad { background: var(--danger); }
.mini .none { background: var(--border); height: 40%; }
.empty { padding: 18px 0; font-size: 13px; color: var(--muted); }
@media (max-width: 560px) { .mini span { width: 3px; } }
</style>
