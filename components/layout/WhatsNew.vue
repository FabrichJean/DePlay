<script setup lang="ts">
import type { IconName } from '~/constants/icons'

// Nouveautés dans la barre latérale : une carte compacte, on passe de l'une à l'autre avec les points, on ferme celle qu'on a lue
interface NewsItem {
  id: string
  title: string
  text: string
  date: string
  icon: IconName
  /** Lien interne, externe, ou ouverture de la palette de commandes */
  to?: string
  external?: boolean
  action?: 'palette'
}

const siteBase = import.meta.dev ? '' : 'https://deplay.fabrich.site'
const MAX = 5
const FRESH_DAYS = 7

// Du plus récent au plus ancien ; chaque entrée décrit quelque chose qui existe vraiment
const NEWS: NewsItem[] = [
  { id: '2026-10-26-domains', title: 'Custom domains with free HTTPS', text: 'Serve a project on your own domain. The certificate is issued and renewed for you.', date: '2026-10-26', icon: 'globe', to: `${siteBase}/docs#more`, external: true },
  { id: '2026-10-26-deploy-tools', title: 'Auto-deploy, rollback and scheduled tasks', text: 'Deploy on every push, go back to an earlier version in one click, run cron jobs on web services.', date: '2026-10-26', icon: 'rocket', to: `${siteBase}/docs#more`, external: true },
  { id: '2026-10-26-alerts', title: 'Alerts when something breaks', text: 'Get an e-mail, a Slack or Discord message when a build fails or a site goes down.', date: '2026-10-26', icon: 'bell', to: '/settings?tab=notifications' },
  { id: '2026-10-24-console', title: 'New console and command palette', text: 'Press ⌘K to jump to any page or project.', date: '2026-10-24', icon: 'search', action: 'palette' },
  { id: '2026-10-07-cli', title: 'Deploy from your terminal', text: 'One command from any folder: npx deplay-cli deploy.', date: '2026-10-07', icon: 'terminal', to: `${siteBase}/docs#cli`, external: true },
]

const { open: openPalette } = useCommandPalette()

const dismissed = useCookie<string[]>('deplay-news-dismissed', { default: () => [], maxAge: 60 * 60 * 24 * 365 })
const visible = computed(() => NEWS.filter((item) => !dismissed.value.includes(item.id)).slice(0, MAX))

const position = ref(0)
const current = computed(() => visible.value[Math.min(position.value, visible.value.length - 1)])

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
</script>

<template>
  <aside v-if="current" class="news" aria-label="What's new">
    <header class="top">
      <span class="kicker">What's new</span>
      <div v-if="visible.length > 1" class="dots" role="group" aria-label="News">
        <button v-for="(item, index) in visible" :key="item.id" type="button" class="dot" :class="{ on: item.id === current.id }" :aria-label="`${index + 1} of ${visible.length}: ${item.title}`" :aria-current="item.id === current.id" @click="position = index" />
      </div>
      <button type="button" class="close" aria-label="Dismiss" title="Dismiss" @click="dismiss">
        <AppIcon name="x" :size="14" />
      </button>
    </header>

    <component
      :is="current.action ? 'button' : 'NuxtLink'"
      v-bind="current.action ? { type: 'button' } : { to: current.to, external: current.external }"
      class="item"
      @click="current.action === 'palette' ? openPalette() : undefined"
    >
      <span class="chip"><AppIcon :name="current.icon" :size="16" /></span>
      <span class="txt">
        <span class="meta"><b v-if="fresh">New</b>{{ formatDate(current.date) }}</span>
        <strong class="title">{{ current.title }}</strong>
        <span class="desc">{{ current.text }}</span>
      </span>
    </component>

    <button v-if="visible.length > 1" type="button" class="more" @click="next">
      Next <span class="mono">{{ visible.findIndex((item) => item.id === current?.id) + 1 }}/{{ visible.length }}</span>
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
  background: rgba(255, 255, 255, 0.07);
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
  background: rgba(255, 255, 255, 0.04);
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
