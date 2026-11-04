<script setup lang="ts">
import type { IconName } from '~/constants/icons'

// Nouveautés dans la barre latérale : une carte compacte, on passe de l'une à l'autre avec les points, on ferme celle qu'on a lue.
// La liste vient de l'administration (onglet News) via /api/platform.
const MAX = 5
const FRESH_DAYS = 7

// <component :is="'NuxtLink'"> ne retrouve pas le composant par son nom : on le résout explicitement
const NuxtLink = resolveComponent('NuxtLink')

const { data: platform } = usePlatform()
const { open: openPalette } = useCommandPalette()

const dismissed = useCookie<string[]>('deplay-news-dismissed', { default: () => [], maxAge: 60 * 60 * 24 * 365 })
const visible = computed(() => (platform.value?.news ?? []).filter((item) => !dismissed.value.includes(item.id)).slice(0, MAX))

const position = ref(0)
const current = computed(() => visible.value[Math.min(position.value, visible.value.length - 1)])
const index = computed(() => visible.value.findIndex((item) => item.id === current.value?.id))

function dismiss() {
  if (!current.value) return
  dismissed.value = [...dismissed.value, current.value.id]
  position.value = Math.min(position.value, Math.max(0, visible.value.length - 1))
}

function next() {
  position.value = (position.value + 1) % visible.value.length
}

function formatDate(value: string): string {
  return new Date(`${value}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// « New » pendant une semaine : le calcul se fait une fois montée, pour ne pas différer entre serveur et navigateur
const now = ref(0)
onMounted(() => { now.value = Date.now() })
const fresh = computed(() => !!current.value && now.value > 0 && now.value - new Date(`${current.value.date}T12:00:00`).getTime() < FRESH_DAYS * 86_400_000)

// Ce que fait un clic : ouvrir la palette, suivre un lien, ou rien
const kind = computed(() => (current.value?.action === 'palette' ? 'palette' : current.value?.link ? 'link' : 'none'))
const external = computed(() => !!current.value?.link.startsWith('http'))
</script>

<template>
  <aside v-if="current" class="news" :aria-label="$t('What\'s new')">
    <header class="top">
      <span class="kicker">{{ $t('What\'s new') }}</span>
      <div v-if="visible.length > 1" class="dots" role="group" :aria-label="$t('News')">
        <button v-for="(item, index) in visible" :key="item.id" type="button" class="dot" :class="{ on: item.id === current.id }" :aria-label="`${index + 1} of ${visible.length}: ${item.title}`" :aria-current="item.id === current.id" @click="position = index" />
      </div>
      <button type="button" class="close" :aria-label="$t('Dismiss')" :title="$t('Dismiss')" @click="dismiss">
        <AppIcon name="x" :size="14" />
      </button>
    </header>

    <component
      :is="kind === 'palette' ? 'button' : kind === 'link' ? NuxtLink : 'div'"
      v-bind="kind === 'palette' ? { type: 'button' } : kind === 'link' ? { to: current.link, external, ...(current.newTab ? { target: '_blank', rel: 'noopener' } : {}) } : {}"
      class="item"
      :class="{ static: kind === 'none' }"
      @click="kind === 'palette' ? openPalette() : undefined"
    >
      <span class="chip"><AppIcon :name="(current.icon as IconName)" :size="16" /></span>
      <span class="txt">
        <span class="meta"><b v-if="fresh">{{ $t('New') }}</b>{{ formatDate(current.date) }}</span>
        <strong class="title">{{ $t(current.title) }}</strong>
        <span v-if="current.text" class="desc">{{ $t(current.text) }}</span>
      </span>
    </component>

    <button v-if="visible.length > 1" type="button" class="more" @click="next">
      {{ $t('Next') }} <span class="mono">{{ index + 1 }}/{{ visible.length }}</span>
      <AppIcon name="arrowRight" :size="12" />
    </button>
  </aside>
</template>

<style scoped>
.news {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px 12px 10px;
  border: 1px solid var(--border-strong);
  border-radius: 12px;
  background:
    radial-gradient(120% 90% at 0% 0%, rgba(59, 130, 246, 0.13), transparent 62%),
    #0b0b0e;
}

.top {
  display: flex;
  align-items: center;
  gap: 8px;
}

.kicker {
  flex: 1;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--muted);
}

.dots {
  display: flex;
  gap: 4px;
}

.dot {
  width: 6px;
  height: 6px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--border-strong);
  cursor: pointer;
  transition: background 0.15s, width 0.15s;
}

.dot:hover {
  background: var(--subtle);
}

.dot.on {
  width: 14px;
  border-radius: 3px;
  background: var(--primary);
}

.close {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--subtle);
  cursor: pointer;
  transition: color 0.15s, background 0.15s;
}

.close:hover {
  color: var(--text);
  background: var(--tint-3);
}

.item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px;
  margin: 0 -8px;
  width: calc(100% + 16px);
  border: 0;
  border-radius: 9px;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 0.12s;
}

.item:hover {
  background: var(--tint-2);
}

.item.static {
  cursor: default;
}

.item.static:hover {
  background: none;
}

.chip {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  border: 1px solid var(--primary-border);
  border-radius: 8px;
  background: var(--primary-soft);
  color: var(--primary);
}

.txt {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--subtle);
}

.meta b {
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--primary);
  color: #fff;
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.title {
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.3;
}

.desc {
  font-size: 12px;
  line-height: 1.4;
  color: var(--muted);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.more {
  display: inline-flex;
  align-items: center;
  align-self: flex-end;
  gap: 6px;
  padding: 2px 4px;
  border: 0;
  background: none;
  color: var(--muted);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}

.more:hover {
  color: var(--text);
}

.more .mono {
  font-family: var(--font-mono);
  color: var(--subtle);
}

/* Écran peu haut : on ne garde que le titre */
@media (max-height: 820px) {
  .desc {
    display: none;
  }
}

@media (max-height: 700px) {
  .more {
    display: none;
  }
}
</style>
