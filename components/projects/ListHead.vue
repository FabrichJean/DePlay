<script setup lang="ts">
import type { ListStat } from '~/types/list'

// En-tête commun des pages de liste : titre, sous-titre, bouton de création, puis une ligne de chiffres
defineProps<{
  title: string
  subtitle: string
  newTo?: string
  newLabel?: string
  /** Vide tant que les données ne sont pas chargées : la ligne de chiffres n'apparaît pas */
  stats: ListStat[]
}>()
</script>

<template>
  <header class="lh">
    <div class="lh-top">
      <div>
        <h1>{{ $t(title) }}</h1>
        <p class="subtitle">{{ $t(subtitle) }}</p>
      </div>
      <NuxtLink v-if="newTo" :to="newTo" class="btn btn-primary">
        <AppIcon name="plus" :size="14" />
        {{ $t(newLabel ?? 'New') }}
      </NuxtLink>
    </div>

    <section v-if="stats.length" class="strip" :style="{ '--n': stats.length }" :aria-label="`${title} summary`">
      <div v-for="stat in stats" :key="stat.label" class="cell">
        <span class="label">{{ $t(stat.label) }}</span>
        <span class="num">{{ stat.value }}</span>
        <span v-if="stat.percent != null" class="meter" :class="{ warn: stat.percent >= 75, bad: stat.percent >= 90 }"><span :style="{ width: `${Math.max(stat.percent > 0 ? 2 : 0, stat.percent)}%` }" /></span>
        <span class="note" :class="stat.tone">{{ $t(stat.note) }}</span>
      </div>
    </section>
  </header>
</template>

<style scoped>
.lh { display: flex; flex-direction: column; gap: 18px; }
.lh-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
h1 { font-size: 26px; font-weight: 700; letter-spacing: -0.025em; line-height: 1.15; }
.subtitle { margin-top: 4px; max-width: 720px; color: var(--muted); font-size: 13.5px; }
.strip { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); border: 1px solid var(--border); border-radius: var(--radius-lg); background: linear-gradient(180deg, var(--card-top), var(--card)); box-shadow: inset 0 1px 0 var(--tint-1); overflow: hidden; }
.cell { display: flex; flex-direction: column; gap: 4px; min-width: 0; padding: 15px 18px; }
.cell + .cell { border-left: 1px solid var(--border); }
.cell .label { font-size: 10px; white-space: nowrap; }
.num { font-size: 26px; font-weight: 700; letter-spacing: -0.03em; line-height: 1.1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.note { min-height: 14px; font-family: var(--font-mono); font-size: 11px; color: var(--subtle); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.note.bad { color: var(--danger); }
.note.warn { color: var(--warn); }
.meter { height: 4px; margin: 4px 0 1px; border-radius: 2px; background: var(--border); overflow: hidden; }
.meter span { display: block; height: 100%; border-radius: 2px; background: var(--primary); }
.meter.warn span { background: var(--warn); }
.meter.bad span { background: var(--danger); }
@media (max-width: 900px) {
  .strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .cell:nth-child(odd) { border-left: 0; }
  .cell:nth-child(n + 3) { border-top: 1px solid var(--border); }
}
</style>
