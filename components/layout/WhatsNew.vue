<script setup lang="ts">
// Carte « nouveautés » de la barre latérale : pile de cartes, la plus récente devant, que l'on ferme une à une
interface NewsItem {
  id: string
  title: string
  date: string
  to: string
  external?: boolean
  preview: 'ui' | 'build' | 'cli'
}

const siteBase = import.meta.dev ? '' : 'https://deplay.fabrich.site'

// Du plus récent au plus ancien
const NEWS: NewsItem[] = [
  { id: '2026-10-24-console', title: 'New console and command palette', date: '2026-10-24', to: '/usage', preview: 'ui' },
  { id: '2026-10-11-builds', title: 'Builds now get 2 GB and 2 vCPU', date: '2026-10-11', to: `${siteBase}/docs#deploy`, external: true, preview: 'build' },
  { id: '2026-10-07-cli', title: 'Deploy from your terminal with deplay-cli', date: '2026-10-07', to: `${siteBase}/docs#cli`, external: true, preview: 'cli' },
]

const dismissed = useCookie<string[]>('deplay-news-dismissed', { default: () => [], maxAge: 60 * 60 * 24 * 365 })
const visible = computed(() => NEWS.filter((item) => !dismissed.value.includes(item.id)).slice(0, 3))
const front = computed(() => visible.value[0])

function dismiss() {
  if (front.value) dismissed.value = [...dismissed.value, front.value.id]
}

function formatDate(value: string): string {
  return new Date(`${value}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
}
</script>

<template>
  <div v-if="front" class="news" :style="{ '--n': visible.length }">
    <span v-if="visible.length > 2" class="layer l2" aria-hidden="true" />
    <span v-if="visible.length > 1" class="layer l1" aria-hidden="true" />

    <article class="ncard">
      <NuxtLink :to="front.to" :external="front.external" class="body">
        <div class="preview" :class="`p-${front.preview}`" aria-hidden="true">
          <template v-if="front.preview === 'cli'">
            <div class="mini"><i /><i /><i /></div>
            <div class="line"><b>$</b> npx deplay-cli deploy</div>
            <div class="line mut">› Packing 12 files</div>
            <div class="line ok">✔ Live at my-site.fabrich.site</div>
          </template>
          <template v-else-if="front.preview === 'build'">
            <div class="big">2<small>GB</small> <span>·</span> 2<small>vCPU</small></div>
            <div class="bar"><i /></div>
            <div class="line mut">per build, isolated container</div>
          </template>
          <template v-else>
            <div class="pal"><span>Search or jump to…</span><kbd>⌘K</kbd></div>
            <div class="pal-row on">Overview</div>
            <div class="pal-row">Websites</div>
            <div class="pal-row">New website</div>
          </template>
        </div>
        <div class="text">
          <p class="title">{{ front.title }}</p>
          <p class="date">{{ formatDate(front.date) }}</p>
        </div>
      </NuxtLink>
      <button type="button" class="close" aria-label="Dismiss" @click="dismiss">
        <AppIcon name="x" :size="18" />
      </button>
    </article>
  </div>
</template>

<style scoped>
.news {
  position: relative;
  padding-top: 12px;
}

.layer {
  position: absolute;
  left: 0;
  right: 0;
  height: 40px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: #0b0b0e;
}

.l1 {
  top: 6px;
  left: 8px;
  right: 8px;
  opacity: 0.9;
}

.l2 {
  top: 0;
  left: 16px;
  right: 16px;
  background: #09090b;
  opacity: 0.8;
}

.ncard {
  position: relative;
  border: 1px solid var(--border-strong);
  border-radius: 14px;
  background: #0d0d10;
  overflow: hidden;
  box-shadow: 0 -10px 24px -14px rgba(0, 0, 0, 0.9);
}

.body {
  display: block;
}

.preview {
  height: 104px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 5px;
  background:
    radial-gradient(90% 120% at 50% 0%, rgba(59, 130, 246, 0.16), transparent 70%),
    #060608;
  border-bottom: 1px solid var(--border);
  font-family: var(--font-mono);
  font-size: 10.5px;
}

.mini {
  display: flex;
  gap: 4px;
  margin-bottom: 3px;
}

.mini i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #2a2a30;
}

.mini i:nth-child(1) { background: #ff5f57; }
.mini i:nth-child(2) { background: #febc2e; }
.mini i:nth-child(3) { background: #28c840; }

.line {
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.line b {
  color: var(--subtle);
  font-weight: 400;
}

.line.mut {
  color: var(--muted);
}

.line.ok {
  color: var(--ok);
}

.big {
  font-family: var(--font-sans);
  font-size: 30px;
  font-weight: 700;
  letter-spacing: -0.04em;
  line-height: 1;
}

.big small {
  font-size: 13px;
  font-weight: 500;
  color: var(--muted);
  margin: 0 2px 0 3px;
  letter-spacing: 0;
}

.big span {
  color: var(--subtle);
  margin: 0 4px;
}

.bar {
  height: 3px;
  border-radius: 2px;
  background: var(--border);
  overflow: hidden;
}

.bar i {
  display: block;
  width: 70%;
  height: 100%;
  background: linear-gradient(90deg, var(--primary), #22d3ee);
}

.pal {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px;
  border: 1px solid var(--border-strong);
  border-radius: 6px;
  color: var(--muted);
  font-family: var(--font-sans);
}

.pal kbd {
  font-family: var(--font-mono);
  font-size: 9px;
  color: var(--subtle);
}

.pal-row {
  padding: 3px 8px;
  border-radius: 4px;
  color: var(--muted);
  font-family: var(--font-sans);
}

.pal-row.on {
  background: rgba(255, 255, 255, 0.07);
  color: var(--text);
}

.text {
  padding: 12px 52px 14px 16px;
}

.title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.date {
  margin-top: 2px;
  font-size: 13px;
  color: var(--muted);
}

/* Écran peu haut : l'illustration rétrécit, puis disparaît ; la pile de cartes reste visible */
@media (max-height: 880px) {
  .preview {
    height: 70px;
    padding: 8px 14px;
    gap: 3px;
  }

  .preview .mini,
  .preview .line:nth-child(n + 3),
  .preview .pal-row:nth-child(n + 3),
  .preview .bar {
    display: none;
  }

  .big {
    font-size: 24px;
  }
}

@media (max-height: 800px) {
  .preview {
    display: none;
  }
}

.close {
  position: absolute;
  right: 12px;
  bottom: 14px;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  color: var(--muted);
  transition: color 0.15s, background 0.15s;
}

.close:hover {
  color: var(--text);
  background: rgba(255, 255, 255, 0.07);
}
</style>
