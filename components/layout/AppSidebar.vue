<script setup lang="ts">
import type { IconName } from '~/constants/icons'

interface NavItem {
  label: string
  icon: IconName
  to: string
  children?: { label: string, to: string, icon: IconName }[]
}

const navigation: NavItem[] = [
  { label: 'Overview', icon: 'grid', to: '/' },
  {
    label: 'Projects',
    icon: 'layers',
    to: '/websites',
    children: [
      { label: 'Websites', to: '/websites', icon: 'globe' },
      { label: 'Web services', to: '/webservices', icon: 'server' },
    ],
  },
  { label: 'Deployments', icon: 'box', to: '/deployments' },
  { label: 'Logs', icon: 'file', to: '/logs' },
  { label: 'Usage', icon: 'activity', to: '/usage' },
]

const route = useRoute()
const isActive = (to: string) => (to === '/' ? route.path === '/' : route.path === to || route.path.startsWith(`${to}/`))
const groupOpen = (item: NavItem) => !!item.children?.some((child) => isActive(child.to))

const siteBase = import.meta.dev ? '' : 'https://deplay.fabrich.site'
const footerLinks = [
  { label: 'Docs', to: `${siteBase}/docs` },
  { label: 'Runtimes', to: `${siteBase}/runtimes` },
  { label: 'CLI', to: `${siteBase}/docs#cli` },
]

// Stockage du compte (déjà chargé par la page, partagé par la clé « projects »)
const { data: projectsData } = useProjects()
const storage = computed(() => projectsData.value?.usage.items.find((item) => item.label === 'Storage'))

const cliCopied = ref(false)
async function copyCli() {
  try { await navigator.clipboard.writeText('npx deplay-cli deploy') } catch { return }
  cliCopied.value = true
  setTimeout(() => { cliCopied.value = false }, 1500)
}

const { open: openPalette } = useCommandPalette()
const isMac = import.meta.client && /Mac|iPhone|iPad/.test(navigator.platform)

// Compte Clerk connecté : nom complet (ou début de l'e-mail), e-mail et initiales
const { user: clerkUser } = useUser()

const email = computed(() => clerkUser.value?.primaryEmailAddress?.emailAddress ?? '')
const displayName = computed(() => clerkUser.value?.fullName || email.value.split('@')[0] || 'Account')
const initials = computed(() => {
  const words = displayName.value.split(/[\s._-]+/).filter(Boolean)
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : displayName.value.slice(0, 2)
  return letters.toUpperCase()
})

// Menu du compte : s'ouvre au clic, se ferme au clic ailleurs, sur Échap ou après un choix
const clerk = useClerk()
const menuOpen = ref(false)
const accountRef = ref<HTMLElement | null>(null)

function onDocumentClick(event: MouseEvent) {
  if (menuOpen.value && !accountRef.value?.contains(event.target as Node)) menuOpen.value = false
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') menuOpen.value = false
}
onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onKeydown)
})

async function signOut() {
  menuOpen.value = false
  await clerk.value?.signOut({ redirectUrl: '/sign-in' })
}
</script>

<template>
  <aside class="sidebar">
    <div class="ws">
      <NuxtLink to="/" class="ws-main">
        <span class="ws-logo" aria-hidden="true"><svg width="20" height="20" viewBox="12 26 103 108" fill="none"><defs><linearGradient id="dpl-side" x1="20" y1="20" x2="115" y2="135" gradientUnits="userSpaceOnUse"><stop stop-color="#3B82F6"/><stop offset="1" stop-color="#06B6D4"/></linearGradient></defs><path d="M28 35C24.7 33.1 20.5 35.5 20.5 39.3V61.1C20.5 63.5 21.8 65.7 23.9 66.9L67.4 92.1C70.7 94 74.8 91.6 74.8 87.8V66C74.8 63.6 73.6 61.4 71.5 60.2L28 35Z" fill="url(#dpl-side)"/><path d="M28 125C24.7 126.9 20.5 124.5 20.5 120.7V98.9C20.5 96.5 21.8 94.3 23.9 93.1L67.4 67.9C70.7 66 74.8 68.4 74.8 72.2V94C74.8 96.4 73.6 98.6 71.5 99.8L28 125Z" fill="url(#dpl-side)" opacity="0.92"/><path d="M67.4 92.1L103.2 71.4C106.5 69.5 106.5 64.7 103.2 62.8L67.4 42.1C64.1 40.2 60 42.6 60 46.4V87.8C60 91.6 64.1 94 67.4 92.1Z" fill="url(#dpl-side)"/></svg></span>
        <span class="ws-name">{{ displayName }}</span>
        <AppIcon name="chevronsUpDown" :size="14" class="ws-chev" />
      </NuxtLink>
      <NuxtLink to="/settings" class="ws-gear" aria-label="Settings"><AppIcon name="settings" :size="16" /></NuxtLink>
    </div>

    <button type="button" class="palette-btn" @click="openPalette">
      <AppIcon name="search" :size="15" />
      <span>Search…</span>
      <kbd>{{ isMac ? '⌘' : 'Ctrl' }} K</kbd>
    </button>

    <nav class="nav" aria-label="Main">
      <p class="label nav-title">Menu</p>
      <template v-for="item in navigation" :key="item.label">
        <NuxtLink :to="item.to" class="nav-link" :class="{ 'is-active': !item.children && isActive(item.to) }">
          <AppIcon :name="item.icon" :size="16" />
          {{ item.label }}
          <AppIcon v-if="item.children" name="chevronRight" :size="13" class="caret" :class="{ open: groupOpen(item) }" />
        </NuxtLink>
        <div v-if="item.children && groupOpen(item)" class="sub">
          <NuxtLink v-for="child in item.children" :key="child.to" :to="child.to" class="nav-link sub-link" :class="{ 'is-active': isActive(child.to) }">
            <AppIcon :name="child.icon" :size="14" />
            {{ child.label }}
          </NuxtLink>
        </div>
      </template>
    </nav>

    <div class="spacer" />

    <div class="cards">
      <button type="button" class="info-card" @click="copyCli">
        <span class="label">Deploy from terminal</span>
        <code><span>$</span> npx deplay-cli deploy</code>
        <small>{{ cliCopied ? 'Copied ✓' : 'Click to copy' }}</small>
      </button>
      <NuxtLink v-if="storage" to="/usage" class="info-card storage" :class="{ warn: (storage.percent ?? 0) >= 80 }">
        <span class="label">Storage</span>
        <span class="st-val">{{ storage.value }}</span>
        <span class="st-bar"><i :style="{ width: `${Math.min(100, storage.percent ?? 0)}%` }" /></span>
      </NuxtLink>
    </div>

    <div class="foot-links">
      <NuxtLink v-for="link in footerLinks" :key="link.label" :to="link.to" external>{{ link.label }}</NuxtLink>
    </div>

    <div ref="accountRef" class="account">
      <Transition name="menu">
        <div v-if="menuOpen" class="menu" role="menu">
          <NuxtLink to="/settings" class="menu-item" role="menuitem" @click="menuOpen = false">
            <AppIcon name="settings" :size="16" />
            Settings
          </NuxtLink>
          <button type="button" class="menu-item danger" role="menuitem" @click="signOut">
            <AppIcon name="logout" :size="16" />
            Sign out
          </button>
        </div>
      </Transition>

      <button type="button" class="user" :class="{ open: menuOpen }" aria-haspopup="menu" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen">
        <img v-if="clerkUser?.imageUrl" :src="clerkUser.imageUrl" class="avatar avatar-img" alt="" referrerpolicy="no-referrer">
        <div v-else class="avatar" aria-hidden="true">{{ initials }}</div>
        <div class="user-info">
          <p class="user-name">{{ displayName }}</p>
          <p class="user-role">{{ email }}</p>
        </div>
        <AppIcon name="arrowUp" :size="16" class="user-chevron" />
      </button>
    </div>
  </aside>
</template>

<style scoped>
.sidebar {
  position: sticky;
  top: 0;
  height: 100vh;
  display: flex;
  flex-direction: column;
  padding: 12px 10px 10px 12px;
  background: var(--sidebar);
  overflow: hidden;
  transition: opacity 0.15s ease;
}

.shell.is-collapsed .sidebar {
  opacity: 0;
  pointer-events: none;
}

.ws {
  display: flex;
  gap: 6px;
  margin-bottom: 8px;
}

.ws-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 9px;
  height: 38px;
  padding: 0 10px 0 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--card);
  transition: border-color 0.15s;
}

.ws-main:hover,
.ws-gear:hover {
  border-color: var(--border-strong);
}

.ws-logo {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: rgba(59, 130, 246, 0.1);
}

.ws-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13.5px;
  font-weight: 600;
}

.ws-chev {
  color: var(--subtle);
}

.ws-gear {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--card);
  color: var(--muted);
  transition: color 0.15s, border-color 0.15s;
}

.ws-gear:hover {
  color: var(--text);
}

.palette-btn {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  height: 36px;
  padding: 0 10px;
  margin-bottom: 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--card);
  color: var(--muted);
  font-size: 13px;
  text-align: left;
  transition: border-color 0.15s, color 0.15s;
}

.palette-btn:hover {
  border-color: var(--border-strong);
  color: var(--text);
}

.palette-btn span {
  flex: 1;
}

.palette-btn kbd {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--subtle);
  padding: 1px 5px;
  border: 1px solid var(--border-strong);
  border-radius: 4px;
}

.nav {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.nav-title {
  padding: 0 10px 8px;
  font-size: 10.5px;
  color: var(--subtle);
}

.nav-link {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 34px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  color: var(--muted);
  font-size: 13.5px;
  font-weight: 500;
  transition: color 0.15s, background 0.15s;
}

.nav-link:hover {
  color: var(--text);
  background: rgba(255, 255, 255, 0.04);
}

.nav-link.is-active {
  color: var(--text);
  background: rgba(255, 255, 255, 0.07);
}

.nav-link.is-active svg {
  color: var(--primary);
}

.caret {
  margin-left: auto;
  color: var(--subtle);
  transition: transform 0.15s;
}

.caret.open {
  transform: rotate(90deg);
}

.sub {
  margin: 1px 0 3px 17px;
  padding-left: 8px;
  border-left: 1px solid var(--border);
}

.sub-link {
  height: 32px;
  font-size: 13px;
}

.spacer {
  flex: 1;
}

.cards {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 10px;
}

.info-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: linear-gradient(180deg, rgba(59, 130, 246, 0.07), transparent), var(--card);
  text-align: left;
  transition: border-color 0.15s;
}

.info-card:hover {
  border-color: var(--border-strong);
}

.info-card .label {
  font-size: 10px;
  color: var(--subtle);
}

.info-card code {
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--text);
}

.info-card code span {
  color: var(--subtle);
}

.info-card small {
  font-size: 11px;
  color: var(--subtle);
}

.info-card.storage {
  background: var(--card);
}

.st-val {
  font-family: var(--font-mono);
  font-size: 12px;
}

.st-bar {
  height: 3px;
  border-radius: 2px;
  background: var(--border);
  overflow: hidden;
}

.st-bar i {
  display: block;
  height: 100%;
  background: var(--primary);
}

.info-card.warn {
  border-color: rgba(245, 158, 11, 0.4);
}

.info-card.warn .st-bar i {
  background: var(--warn);
}

.foot-links {
  display: flex;
  gap: 14px;
  padding: 0 4px 8px;
  font-size: 12px;
  color: var(--subtle);
}

.foot-links a:hover {
  color: var(--text);
}

.account {
  position: relative;
}

.user {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--card);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s;
}

.user:hover,
.user.open {
  background: var(--card-hover);
}

.menu {
  position: absolute;
  left: 0;
  right: 0;
  bottom: calc(100% + 6px);
  padding: 6px;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: 0 18px 40px -16px rgba(0, 0, 0, 0.7);
}

.menu-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 10px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--text);
  font: inherit;
  font-size: 13.5px;
  text-align: left;
  cursor: pointer;
}

.menu-item:hover {
  background: var(--card-hover);
}

.menu-item.danger {
  color: #f87171;
}

.menu-enter-active,
.menu-leave-active {
  transition: opacity 0.14s ease, transform 0.14s ease;
}

.menu-enter-from,
.menu-leave-to {
  opacity: 0;
  transform: translateY(4px);
}

.avatar {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: linear-gradient(135deg, #1e3a5f, #0f1d33);
  font-size: 13px;
  font-weight: 600;
  color: var(--primary);
}

.user-info {
  flex: 1;
  min-width: 0;
}

.avatar-img {
  object-fit: cover;
}

.user-name,
.user-role {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-name {
  font-weight: 600;
}

.user-role {
  font-size: 12px;
  color: var(--muted);
}

.user-chevron {
  color: var(--muted);
  transform: rotate(180deg);
  transition: transform 0.18s ease;
}

.user.open .user-chevron {
  transform: rotate(0deg);
}

@media (max-width: 900px) {
  .sidebar {
    position: static;
    height: auto;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    padding: 16px;
  }

  .brand {
    margin-bottom: 0;
  }

  .nav {
    flex-direction: row;
    gap: 4px;
    overflow-x: auto;
    width: 100%;
  }

  .nav-group {
    flex-direction: row;
  }

  .nav-title,
  .sub {
    display: none;
  }

  .nav-link {
    white-space: nowrap;
  }

  .account,
  .palette-btn,
  .cards,
  .foot-links,
  .ws-gear,
  .spacer {
    display: none;
  }
}
</style>
