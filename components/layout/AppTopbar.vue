<script setup lang="ts">
// Barre du haut du panneau : repli de la barre latérale, fil d'Ariane, accès rapides
const route = useRoute()
const { toggle } = useSidebar()
const { open: openPalette } = useCommandPalette()

const LABELS: Record<string, { section: string, page?: string }> = {
  '/': { section: 'Overview' },
  '/websites': { section: 'Projects', page: 'Websites' },
  '/webservices': { section: 'Projects', page: 'Web services' },
  '/shells': { section: 'Projects', page: 'Shells' },
  '/buckets': { section: 'Projects', page: 'Buckets' },
  '/deployments': { section: 'Deployments' },
  '/logs': { section: 'Logs' },
  '/usage': { section: 'Usage' },
  '/settings': { section: 'Settings' },
}

const crumbs = computed(() => {
  const path = route.path.replace(/\/$/, '') || '/'
  const exact = LABELS[path]
  if (exact) return [exact.section, ...(exact.page ? [exact.page] : [])]
  if (path.startsWith('/shell/')) return ['Projects', 'Shell']
  if (path.startsWith('/buckets/')) return ['Projects', 'Bucket']
  if (path.startsWith('/projects/')) return ['Projects', 'Project']
  if (path.startsWith('/deployments/')) return ['Deployments', 'Deployment']
  if (path.startsWith('/new')) return ['Projects', 'New']
  return []
})

// « New project » ouvre un petit menu : site web ou service web
const menuOpen = ref(false)
const menuRoot = ref<HTMLElement | null>(null)

function closeMenu(event?: Event) {
  if (event && menuRoot.value?.contains(event.target as Node)) return
  menuOpen.value = false
}

onMounted(() => document.addEventListener('click', closeMenu))
onBeforeUnmount(() => document.removeEventListener('click', closeMenu))
watch(() => route.fullPath, () => { menuOpen.value = false })

// Feuille « nouveau projet » de MobileNav
const mobileSheet = useState<string | null>('mobile-sheet', () => null)

const docsUrl = import.meta.dev ? '/docs' : 'https://deplay.fabrich.site/docs'
</script>

<template>
  <header class="topbar">
    <button type="button" class="icon-btn toggle" :aria-label="$t('Toggle sidebar')" @click="toggle">
      <AppIcon name="sidebar" :size="16" />
    </button>

    <nav class="crumbs" :aria-label="$t('Breadcrumb')">
      <NuxtLink to="/" class="crumb-home" :aria-label="$t('Overview')"><AppIcon name="home" :size="14" /></NuxtLink>
      <template v-for="(crumb, index) in crumbs" :key="crumb">
        <AppIcon name="chevronRight" :size="13" class="sep" />
        <span :class="{ last: index === crumbs.length - 1 }">{{ $t(crumb) }}</span>
      </template>
    </nav>

    <div class="actions">
      <PrefsSwitch />
      <button type="button" class="icon-btn" :aria-label="$t('Search')" @click="openPalette"><AppIcon name="search" :size="15" /></button>
      <button type="button" class="icon-btn add" :aria-label="$t('New project')" @click="mobileSheet = 'new'"><AppIcon name="plus" :size="16" /></button>
      <NuxtLink :to="docsUrl" external class="icon-btn docs" :aria-label="$t('Documentation')"><AppIcon name="book" :size="15" /></NuxtLink>
      <div ref="menuRoot" class="newwrap" @keydown.esc="menuOpen = false">
        <button type="button" class="btn btn-primary new" aria-haspopup="menu" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen">
          <AppIcon name="plus" :size="14" />
          {{ $t('New project') }}
          <AppIcon name="chevronsUpDown" :size="13" class="caret" />
        </button>
        <div v-if="menuOpen" class="newmenu" role="menu">
          <NuxtLink to="/new/website" class="newitem" role="menuitem">
            <AppIcon name="globe" :size="16" />
            <span><b>{{ $t('Website') }}</b><small>{{ $t('Static site or framework project') }}</small></span>
          </NuxtLink>
          <NuxtLink to="/new/website?type=webservice" class="newitem" role="menuitem">
            <AppIcon name="server" :size="16" />
            <span><b>{{ $t('Web service') }}</b><small>{{ $t('Node.js or Python process') }}</small></span>
          </NuxtLink>
          <NuxtLink to="/new/bucket" class="newitem" role="menuitem">
            <AppIcon name="database" :size="16" />
            <span><b>{{ $t('Bucket') }}</b><small>{{ $t('File storage with a file manager') }}</small></span>
          </NuxtLink>
          <NuxtLink to="/new/shell" class="newitem" role="menuitem">
            <AppIcon name="terminal" :size="16" />
            <span><b>{{ $t('Shell') }}</b><small>{{ $t('Terminal and workspace, no deployment') }}</small></span>
          </NuxtLink>
        </div>
      </div>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 20px 6px;
}

.crumbs {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 13px;
  color: var(--muted);
}

.crumb-home {
  display: grid;
  place-items: center;
  color: var(--muted);
}

.crumb-home:hover {
  color: var(--text);
}

.sep {
  color: var(--subtle);
}

.last {
  color: var(--text);
  font-weight: 500;
}

.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.new {
  height: 34px;
  padding: 0 12px 0 14px;
}

.caret {
  opacity: 0.7;
}

.newwrap {
  position: relative;
}

.newmenu {
  position: absolute;
  right: 0;
  top: calc(100% + 8px);
  z-index: 30;
  width: 270px;
  padding: 6px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  background: #0c0c10;
  box-shadow: 0 24px 50px -16px rgba(0, 0, 0, 0.8);
}

.newitem {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  color: var(--muted);
}

.newitem:hover {
  background: var(--tint-2);
  color: var(--text);
}

.newitem span {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.newitem b {
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
}

.newitem small {
  font-size: 12px;
  color: var(--muted);
}

@media (max-width: 900px) {
  .topbar {
    position: sticky;
    top: 0;
    z-index: 30;
    gap: 10px;
    padding: calc(10px + env(safe-area-inset-top)) 16px 10px;
    background: var(--bg-glass);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
  }

  .toggle,
  .docs,
  .new,
  .crumb-home,
  .sep,
  .crumbs span:not(.last) {
    display: none;
  }

  /* Le fil d'Ariane devient le titre de la page */
  .crumbs {
    flex: 1;
    min-width: 0;
    height: auto;
    padding: 0;
    border: 0;
  }

  .crumbs .last {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 18px;
    font-weight: 650;
    letter-spacing: -0.02em;
  }

  .actions {
    gap: 6px;
  }

  .add {
    background: var(--primary);
    border-color: transparent;
    color: #fff;
  }
}

@media (min-width: 901px) {
  .add {
    display: none;
  }
}
</style>
