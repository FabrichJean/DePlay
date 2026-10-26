<script setup lang="ts">
// Navigation mobile (écran étroit seulement) : barre d'onglets en bas, feuilles qui montent du bas pour
// les sous-pages, la création d'un projet et le compte. La barre latérale du bureau n'existe pas ici.
import type { IconName } from '~/constants/icons'

type Sheet = 'projects' | 'new' | 'more' | null

const route = useRoute()
const { data: platform } = usePlatform()
const { data: projectsData } = useProjects()
const { user: clerkUser } = useUser()
const clerk = useClerk()
// Partagé avec la barre du haut (bouton « + »)
const sheet = useState<Sheet>('mobile-sheet', () => null)

const isActive = (to: string) => (to === '/' ? route.path === '/' : route.path === to || route.path.startsWith(`${to}/`))

const projectPages: { label: string, to: string, icon: IconName, hint: string }[] = [
  { label: 'Websites', to: '/websites', icon: 'globe', hint: 'Static sites and frameworks' },
  { label: 'Web services', to: '/webservices', icon: 'server', hint: 'Node.js and Python processes' },
  { label: 'Shells', to: '/shells', icon: 'terminal', hint: 'Terminal and workspace' },
  { label: 'Buckets', to: '/buckets', icon: 'database', hint: 'File storage' },
]
const projectPaths = ['/websites', '/webservices', '/shells', '/buckets', '/projects', '/shell', '/new']
const inProjects = computed(() => projectPaths.some((path) => isActive(path)))

const tabs = computed(() => [
  { key: 'overview', label: 'Overview', icon: 'grid' as IconName, to: '/', active: isActive('/') },
  { key: 'projects', label: 'Projects', icon: 'layers' as IconName, active: inProjects.value || sheet.value === 'projects' },
  { key: 'deployments', label: 'Deploys', icon: 'box' as IconName, to: '/deployments', active: isActive('/deployments') },
  { key: 'logs', label: 'Logs', icon: 'file' as IconName, to: '/logs', active: isActive('/logs') },
  { key: 'more', label: 'More', icon: 'more' as IconName, active: ['/usage', '/settings', '/admin'].some((path) => isActive(path)) || sheet.value === 'more' },
])

const createItems: { label: string, hint: string, to: string, icon: IconName }[] = [
  { label: 'Website', hint: 'Static site or framework project', to: '/new/website', icon: 'globe' },
  { label: 'Web service', hint: 'Node.js or Python process', to: '/new/website?type=webservice', icon: 'server' },
  { label: 'Bucket', hint: 'File storage with a file manager', to: '/new/bucket', icon: 'database' },
  { label: 'Shell', hint: 'Terminal and workspace, no deployment', to: '/new/shell', icon: 'terminal' },
]

const moreItems = computed(() => [
  { label: 'Usage', to: '/usage', icon: 'activity' as IconName },
  { label: 'Settings', to: '/settings', icon: 'settings' as IconName },
  ...(platform.value?.admin ? [{ label: 'Administration', to: '/admin', icon: 'shield' as IconName }] : []),
])

const siteBase = import.meta.dev ? '' : 'https://deplay.fabrich.site'
const links = [
  { label: 'Docs', to: `${siteBase}/docs` },
  { label: 'Runtimes', to: `${siteBase}/runtimes` },
  { label: 'CLI', to: `${siteBase}/docs#cli` },
  { label: 'Terms', to: `${siteBase}/terms` },
  { label: 'Privacy', to: `${siteBase}/privacy` },
]

const storage = computed(() => projectsData.value?.usage.items.find((item) => item.label === 'Storage'))
const email = computed(() => clerkUser.value?.primaryEmailAddress?.emailAddress ?? '')
const displayName = computed(() => clerkUser.value?.fullName || email.value.split('@')[0] || 'Account')
const initials = computed(() => {
  const words = displayName.value.split(/[\s._-]+/).filter(Boolean)
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : displayName.value.slice(0, 2)
  return letters.toUpperCase()
})

function onTab(tab: { key: string, to?: string }) {
  if (tab.to) {
    sheet.value = null
    return navigateTo(tab.to)
  }
  sheet.value = sheet.value === tab.key ? null : (tab.key as Sheet)
}

async function signOut() {
  sheet.value = null
  await clerk.value?.signOut({ redirectUrl: '/sign-in' })
}

watch(() => route.fullPath, () => { sheet.value = null })

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') sheet.value = null
}
onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))

// Pas de défilement de la page derrière une feuille ouverte
watch(sheet, (value) => {
  if (import.meta.client) document.documentElement.style.overflow = value ? 'hidden' : ''
})
onBeforeUnmount(() => {
  if (import.meta.client) document.documentElement.style.overflow = ''
})
</script>

<template>
  <div class="mobile-nav">
    <Transition name="fade">
      <div v-if="sheet" class="backdrop" @click="sheet = null" />
    </Transition>

    <Transition name="sheet">
      <section v-if="sheet" class="sheet" role="dialog" aria-modal="true" :aria-label="sheet === 'projects' ? 'Projects' : sheet === 'new' ? 'New project' : 'More'">
        <span class="grip" aria-hidden="true" />

        <template v-if="sheet === 'projects'">
          <h2>Projects</h2>
          <NuxtLink v-for="page in projectPages" :key="page.to" :to="page.to" class="row" :class="{ 'is-active': isActive(page.to) }">
            <span class="ico"><AppIcon :name="page.icon" :size="18" /></span>
            <span class="txt"><b>{{ page.label }}</b><small>{{ page.hint }}</small></span>
            <AppIcon name="chevronRight" :size="15" class="go" />
          </NuxtLink>
          <button type="button" class="cta" @click="sheet = 'new'">
            <AppIcon name="plus" :size="16" />
            New project
          </button>
        </template>

        <template v-else-if="sheet === 'new'">
          <h2>New project</h2>
          <NuxtLink v-for="item in createItems" :key="item.to" :to="item.to" class="row">
            <span class="ico"><AppIcon :name="item.icon" :size="18" /></span>
            <span class="txt"><b>{{ item.label }}</b><small>{{ item.hint }}</small></span>
            <AppIcon name="chevronRight" :size="15" class="go" />
          </NuxtLink>
        </template>

        <template v-else>
          <div class="who">
            <img v-if="clerkUser?.imageUrl" :src="clerkUser.imageUrl" class="avatar" alt="" referrerpolicy="no-referrer">
            <span v-else class="avatar" aria-hidden="true">{{ initials }}</span>
            <span class="txt"><b>{{ displayName }}</b><small>{{ email }}</small></span>
          </div>

          <NuxtLink v-if="storage" to="/usage" class="storage" :class="{ warn: (storage.percent ?? 0) >= 80 }">
            <span class="top"><span>Storage</span><b>{{ storage.value }}</b></span>
            <span class="bar"><i :style="{ width: `${Math.min(100, storage.percent ?? 0)}%` }" /></span>
          </NuxtLink>

          <NuxtLink v-for="item in moreItems" :key="item.to" :to="item.to" class="row" :class="{ 'is-active': isActive(item.to) }">
            <span class="ico"><AppIcon :name="item.icon" :size="18" /></span>
            <span class="txt"><b>{{ item.label }}</b></span>
            <AppIcon name="chevronRight" :size="15" class="go" />
          </NuxtLink>

          <div class="links">
            <NuxtLink v-for="link in links" :key="link.label" :to="link.to" external>{{ link.label }}</NuxtLink>
          </div>

          <button type="button" class="row danger" @click="signOut">
            <span class="ico"><AppIcon name="logout" :size="18" /></span>
            <span class="txt"><b>Sign out</b></span>
          </button>
        </template>
      </section>
    </Transition>

    <nav class="tabbar" aria-label="Main">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        type="button"
        class="tab"
        :class="{ 'is-active': tab.active }"
        :aria-current="tab.active && tab.to ? 'page' : undefined"
        :aria-expanded="!tab.to ? sheet === tab.key : undefined"
        @click="onTab(tab)"
      >
        <AppIcon :name="tab.icon" :size="20" />
        <span>{{ tab.label }}</span>
      </button>
    </nav>
  </div>
</template>

<style scoped>
.mobile-nav {
  display: none;
}

@media (max-width: 900px) {
  .mobile-nav {
    display: block;
  }
}

.tabbar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 46;
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  padding: 6px 8px calc(6px + env(safe-area-inset-bottom));
  border-top: 1px solid var(--border);
  background: rgba(10, 10, 13, 0.96);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}

.tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-height: 50px;
  border-radius: 12px;
  color: var(--muted);
  font-size: 10.5px;
  font-weight: 500;
  -webkit-tap-highlight-color: transparent;
}

.tab.is-active {
  color: var(--text);
}

.tab.is-active svg {
  color: var(--primary);
}

.backdrop {
  position: fixed;
  inset: 0;
  z-index: 44;
  background: rgba(0, 0, 0, 0.6);
}

.sheet {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 45;
  max-height: 82vh;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 16px calc(78px + env(safe-area-inset-bottom));
  border: 1px solid var(--border-strong);
  border-bottom: 0;
  border-radius: 20px 20px 0 0;
  background: #0c0c10;
  box-shadow: 0 -24px 60px -20px rgba(0, 0, 0, 0.9);
}

.grip {
  align-self: center;
  width: 38px;
  height: 4px;
  margin-bottom: 8px;
  border-radius: 4px;
  background: var(--border-strong);
}

h2 {
  margin: 0 4px 6px;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--muted);
}

.row {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  min-height: 56px;
  padding: 8px 10px;
  border-radius: 14px;
  color: var(--text);
  text-align: left;
  -webkit-tap-highlight-color: transparent;
}

.row:active,
.row.is-active {
  background: rgba(255, 255, 255, 0.06);
}

.ico {
  display: grid;
  place-items: center;
  flex: none;
  width: 38px;
  height: 38px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.03);
  color: var(--muted);
}

.row.is-active .ico {
  color: var(--primary);
}

.txt {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.txt b {
  font-size: 15px;
  font-weight: 600;
}

.txt small {
  font-size: 12px;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.go {
  margin-left: auto;
  color: var(--subtle);
}

.row.danger,
.row.danger .ico {
  color: #f87171;
}

.cta {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 48px;
  margin-top: 8px;
  border-radius: 14px;
  background: var(--primary);
  color: #fff;
  font-size: 14.5px;
  font-weight: 600;
}

.who {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 4px 4px 10px;
}

.avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: linear-gradient(135deg, #3b82f6, #06b6d4);
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  object-fit: cover;
}

.storage {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0 0 6px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.025);
  font-size: 12.5px;
  color: var(--muted);
}

.storage .top {
  display: flex;
  justify-content: space-between;
}

.storage .top b {
  color: var(--text);
  font-weight: 600;
}

.bar {
  height: 4px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}

.bar i {
  display: block;
  height: 100%;
  border-radius: 4px;
  background: var(--primary);
}

.storage.warn .bar i {
  background: #f59e0b;
}

.links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  padding: 10px 12px 6px;
  font-size: 12.5px;
  color: var(--muted);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.sheet-enter-active,
.sheet-leave-active {
  transition: transform 0.26s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.sheet-enter-from,
.sheet-leave-to {
  transform: translateY(100%);
}

@media (prefers-reduced-motion: reduce) {
  .fade-enter-active,
  .fade-leave-active,
  .sheet-enter-active,
  .sheet-leave-active {
    transition: none;
  }
}
</style>
