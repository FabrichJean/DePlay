<script setup lang="ts">
import limitsConfig from '~/config/limits.json'
import type { IconName } from '~/constants/icons'
import { isUnlimited, formatLimit } from '~/utils/limits-format.mjs'

useHead({ title: 'Settings · Deplay' })

const { data: platform } = usePlatform()
const { isLoaded, isSignedIn } = useAuth()
const { user } = useUser()
const clerk = useClerk()
const { data } = await useProjects()

// Sections : une à la fois, choisie dans l'adresse (?tab=) pour pouvoir être partagée ou rouverte
const TABS: { key: string, label: string, icon: IconName }[] = [
  { key: 'account', label: 'Account', icon: 'users' },
  { key: 'connections', label: 'Connections', icon: 'link' },
  { key: 'limits', label: 'Plan & limits', icon: 'sliders' },
  { key: 'notifications', label: 'Notifications', icon: 'bell' },
  { key: 'tokens', label: 'CLI tokens', icon: 'key' },
]
const route = useRoute()
const tab = computed(() => TABS.find((entry) => entry.key === route.query.tab)?.key ?? 'account')
const current = computed(() => TABS.find((entry) => entry.key === tab.value)!)
function select(key: string) {
  return navigateTo({ query: key === 'account' ? {} : { tab: key } }, { replace: true })
}

const projects = computed(() => data.value?.projects ?? [])
const usage = computed(() => data.value?.usage)
const count = (type: string) => projects.value.filter((project) => project.type === type && project.role === 'owner').length

const email = computed(() => user.value?.primaryEmailAddress?.emailAddress ?? '')
const displayName = computed(() => user.value?.fullName || email.value.split('@')[0] || 'Account')
const initials = computed(() => {
  const words = displayName.value.split(/[\s._-]+/).filter(Boolean)
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : displayName.value.slice(0, 2)
  return letters.toUpperCase()
})
const memberSince = computed(() => (user.value?.createdAt ? new Date(user.value.createdAt).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : ''))
const clerkGithub = computed(() => (user.value?.externalAccounts ?? []).find((account) => account.provider === 'github' && account.verification?.status === 'verified'))
// La connexion faite avec Deplay passe avant la liaison Clerk (c'est son jeton qui est utilisé)
const { connection, refresh: refreshGithub, connectUrl } = useGithubConnection()
const githubAccount = computed(() => (connection.value.connected ? { username: connection.value.login } : clerkGithub.value))

const disconnecting = ref(false)
const githubError = ref('')
async function disconnectGithub() {
  disconnecting.value = true
  githubError.value = ''
  try {
    await $fetch('/api/github/disconnect', { method: 'POST' })
    await refreshGithub()
  } catch (error) {
    githubError.value = errorText(error)
  } finally {
    disconnecting.value = false
  }
}
const connectGithub = () => { window.location.href = connectUrl('settings') }
// Retour de GitHub vers les réglages
onMounted(() => {
  if (route.query.github === 'denied') githubError.value = 'GitHub access was not granted.'
  else if (route.query.github === 'failed') githubError.value = 'Could not connect GitHub. Please try again.'
})

const copied = ref(false)
async function copyId() {
  if (!user.value?.id) return
  try {
    await navigator.clipboard.writeText(user.value.id)
    copied.value = true
    setTimeout(() => { copied.value = false }, 1500)
  } catch { /* presse-papiers indisponible : l'identifiant reste sélectionnable */ }
}

const openProfile = () => clerk.value?.openUserProfile()
async function signOut() {
  await clerk.value?.signOut({ redirectUrl: '/sign-in' })
}

// Limites de ce compte : celles de config/limits.json, sauf décision de l'administration
const limits = computed(() => platform.value?.limits)
const storage = computed(() => usage.value?.items.find((item) => item.label === 'Storage'))
const quotaMb = computed(() => Math.round((limits.value?.storageQuotaBytes ?? limitsConfig.storageQuotaBytes) / (1024 * 1024)))

interface Meter { label: string, icon: IconName, value: string, percent: number | null, hint: string, to?: string }
const meters = computed<Meter[]>(() => {
  const maxServices = limits.value?.maxWebServices ?? limitsConfig.maxWebServicesPerUser
  const maxShells = limits.value?.maxShellProjects ?? limitsConfig.maxShellProjectsPerUser
  const maxBuckets = limits.value?.maxBuckets ?? limitsConfig.maxBucketsPerUser
  const share = (used: number, max: number) => (isUnlimited(max) ? null : max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 100)
  return [
    {
      label: 'Storage',
      icon: 'hardDrive',
      value: storage.value?.value ?? (isUnlimited(limits.value?.storageQuotaBytes ?? limitsConfig.storageQuotaBytes) ? 'Unlimited' : `${quotaMb.value} MB`),
      percent: storage.value?.percent ?? null,
      hint: 'Shared by websites, web services and buckets',
      to: '/usage',
    },
    { label: 'Web services', icon: 'server', value: `${count('webservice')} / ${formatLimit(maxServices)}`, percent: share(count('webservice'), maxServices), hint: 'Running processes with their own address', to: '/webservices' },
    { label: 'Shells', icon: 'terminal', value: `${count('shell')} / ${formatLimit(maxShells)}`, percent: share(count('shell'), maxShells), hint: 'Terminal workspaces', to: '/shells' },
    { label: 'Buckets', icon: 'database', value: `${count('bucket')} / ${formatLimit(maxBuckets)}`, percent: share(count('bucket'), maxBuckets), hint: 'File storage', to: '/buckets' },
  ]
})

const perBuild = computed(() => {
  const memory = limits.value?.webServiceMemory ?? limitsConfig.webServiceMemory
  const cpus = limits.value?.webServiceCpus ?? limitsConfig.webServiceCpus
  return [
    { label: 'Concurrent builds', value: `${formatLimit(limits.value?.maxBuilds ?? limitsConfig.maxBuildsPerUser)} per account` },
    { label: 'Memory per web service', value: memory === 'unlimited' ? 'Unlimited' : memory.toUpperCase().replace(/G$/, ' GB') },
    { label: 'CPU per web service', value: cpus === 'unlimited' ? 'Unlimited' : `${cpus} core` },
  ]
})
</script>

<template>
  <div class="page">
    <header class="head">
      <h1>{{ $t('Settings') }}</h1>
      <p class="subtitle">{{ $t('Your account, connections, limits, notifications and command-line access.') }}</p>
    </header>

    <section v-if="!(isLoaded && isSignedIn)" class="panel">
      <p class="muted">{{ $t('Sign in to see your settings.') }}</p>
    </section>

    <div v-else class="layout">
      <nav class="tabs" :aria-label="$t('Settings sections')">
        <button
          v-for="entry in TABS"
          :key="entry.key"
          type="button"
          class="tab"
          :class="{ 'is-active': entry.key === tab }"
          :aria-current="entry.key === tab ? 'page' : undefined"
          @click="select(entry.key)"
        >
          <AppIcon :name="entry.icon" :size="16" />
          {{ $t(entry.label) }}
        </button>
      </nav>

      <div class="body">
        <!-- Compte -->
        <template v-if="tab === 'account'">
          <section class="hero" :aria-label="$t('Profile')">
            <img v-if="user?.imageUrl" :src="user.imageUrl" class="avatar" alt="" referrerpolicy="no-referrer">
            <span v-else class="avatar" aria-hidden="true">{{ initials }}</span>
            <div class="who">
              <h2>{{ displayName }}</h2>
              <p class="muted">{{ email || '—' }}</p>
              <div class="chips">
                <span v-if="memberSince" class="chip"><AppIcon name="calendar" :size="12" /> {{ $t('Member since {0}', [memberSince]) }}</span>
                <span v-if="githubAccount" class="chip ok"><AppIcon name="github" :size="12" /> {{ $t('GitHub') }}</span>
                <span v-if="platform?.admin" class="chip accent"><AppIcon name="shield" :size="12" /> {{ $t('Administrator') }}</span>
              </div>
            </div>
            <div class="hero-actions">
              <button type="button" class="btn btn-primary" @click="openProfile"><AppIcon name="edit" :size="14" /> {{ $t('Edit profile') }}</button>
            </div>
          </section>

          <section class="panel">
            <h3>{{ $t('Account details') }}</h3>
            <dl class="facts">
              <div>
                <dt>{{ $t('Name') }}</dt>
                <dd>{{ user?.fullName || '—' }}</dd>
              </div>
              <div>
                <dt>{{ $t('Email') }}</dt>
                <dd class="wrap">{{ email || '—' }}</dd>
              </div>
              <div class="wide">
                <dt>{{ $t('Account ID') }}</dt>
                <dd class="idrow">
                  <code>{{ user?.id || '—' }}</code>
                  <button type="button" class="btn btn-small" :disabled="!user?.id" @click="copyId">
                    <AppIcon :name="copied ? 'check' : 'copy'" :size="13" />
                    {{ $t(copied ? 'Copied' : 'Copy') }}
                  </button>
                </dd>
                <p class="hint">{{ $t('Your permanent identifier. It never changes, even if you change your email.') }}</p>
              </div>
            </dl>
          </section>

          <section class="panel">
            <h3>{{ $t('Security') }}</h3>
            <div class="line">
              <div>
                <p class="name">{{ $t('Password, two-factor authentication and sessions') }}</p>
                <p class="muted">{{ $t('Managed in your account profile.') }}</p>
              </div>
              <button type="button" class="btn" @click="openProfile"><AppIcon name="shield" :size="14" /> {{ $t('Manage') }}</button>
            </div>
            <div class="line">
              <div>
                <p class="name">{{ $t('Sign out') }}</p>
                <p class="muted">{{ $t('End this session on this device.') }}</p>
              </div>
              <button type="button" class="btn btn-danger" @click="signOut"><AppIcon name="logout" :size="14" /> {{ $t('Sign out') }}</button>
            </div>
          </section>
        </template>

        <!-- Connexions -->
        <template v-else-if="tab === 'connections'">
          <section class="panel">
            <h3>{{ $t('Connected accounts') }}</h3>
            <div class="line">
              <div class="provider">
                <span class="ico"><AppIcon name="github" :size="20" /></span>
                <div>
                  <p class="name">{{ $t('GitHub') }}</p>
                  <p class="muted">
                    {{ githubAccount
                      ? `Connected${githubAccount.username ? ` as @${githubAccount.username}` : ''}. Deplay can list your repositories.`
                      : 'Not connected. It is requested when you import a repository.' }}
                  </p>
                </div>
              </div>
              <div class="side">
                <span class="status" :class="{ on: !!githubAccount }">{{ $t(githubAccount ? 'Connected' : 'Not connected') }}</span>
                <template v-if="connection.enabled">
                  <button v-if="connection.connected" type="button" class="btn btn-small" :disabled="disconnecting" @click="disconnectGithub">{{ $t('Disconnect') }}</button>
                  <button type="button" class="btn btn-small" @click="connectGithub">{{ $t(githubAccount ? 'Reconnect GitHub' : 'Connect') }}</button>
                </template>
                <button v-else type="button" class="btn btn-small" @click="openProfile">{{ $t(githubAccount ? 'Manage' : 'Connect') }}</button>
              </div>
            </div>
            <p v-if="githubError" class="hint" role="alert">{{ $t(githubError) }}</p>
            <p class="hint">{{ $t('Deplay only reads the repositories you choose to import. Your GitHub token is never given to the command line or to a shell unless you ask for it.') }}</p>
          </section>
        </template>

        <!-- Forfait et limites -->
        <template v-else-if="tab === 'limits'">
          <section class="panel">
            <div class="panel-head">
              <h3>{{ $t('Resources') }}</h3>
              <NuxtLink to="/usage" class="more">{{ $t('Detailed usage') }} <AppIcon name="arrowRight" :size="13" /></NuxtLink>
            </div>
            <div class="meters">
              <component :is="meter.to ? 'NuxtLink' : 'div'" v-for="meter in meters" :key="meter.label" :to="meter.to" class="meter" :class="{ warn: (meter.percent ?? 0) >= 80 && (meter.percent ?? 0) < 100, full: (meter.percent ?? 0) >= 100 }">
                <span class="m-top">
                  <span class="ico"><AppIcon :name="meter.icon" :size="16" /></span>
                  <span class="m-label">{{ $t(meter.label) }}</span>
                  <b class="m-value">{{ meter.value }}</b>
                </span>
                <span v-if="meter.percent !== null" class="bar" role="progressbar" :aria-valuenow="meter.percent" aria-valuemin="0" aria-valuemax="100" :aria-label="meter.label"><i :style="{ width: `${meter.percent}%` }" /></span>
                <span class="m-hint">{{ $t(meter.hint) }}</span>
              </component>
            </div>
          </section>

          <section class="panel">
            <h3>{{ $t('Per build and service') }}</h3>
            <dl class="facts">
              <div v-for="item in perBuild" :key="item.label">
                <dt>{{ $t(item.label) }}</dt>
                <dd>{{ item.value }}</dd>
              </div>
            </dl>
            <p class="hint">{{ $t('These limits apply to your account. Ask the platform owner if you need more.') }}</p>
          </section>
        </template>

        <!-- Notifications -->
        <NotificationSettings v-else-if="tab === 'notifications'" />

        <!-- Jetons CLI -->
        <template v-else>
          <CliTokens />
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-width: 940px;
}

h1 {
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

h2,
h3 {
  margin: 0;
}

.subtitle,
.muted,
.hint {
  color: var(--muted);
  font-size: 13px;
  line-height: 1.5;
}

.subtitle {
  margin-top: 2px;
}

.hint {
  margin-top: 10px;
  font-size: 12.5px;
}

.layout {
  display: grid;
  grid-template-columns: 196px minmax(0, 1fr);
  gap: 28px;
  align-items: start;
}

.tabs {
  position: sticky;
  top: 20px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.tab {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 38px;
  padding: 0 12px;
  border-radius: var(--radius-sm);
  color: var(--muted);
  font-size: 13.5px;
  font-weight: 500;
  text-align: left;
  white-space: nowrap;
  transition: color 0.15s, background 0.15s;
}

.tab:hover {
  color: var(--text);
  background: var(--tint-2);
}

.tab.is-active {
  color: var(--text);
  background: var(--tint-3);
}

.tab.is-active svg {
  color: var(--primary);
}

.body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.panel,
.hero {
  padding: 20px 22px;
  background: linear-gradient(180deg, var(--card-top) 0%, var(--card) 100%);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: inset 0 1px 0 var(--tint-1);
}

.panel h3 {
  margin-bottom: 14px;
  font-size: 15px;
  font-weight: 600;
}

.panel-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.more {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  color: var(--primary);
}

.hero {
  display: flex;
  align-items: center;
  gap: 18px;
  background:
    radial-gradient(120% 140% at 0% 0%, rgba(59, 130, 246, 0.12), transparent 60%),
    linear-gradient(180deg, var(--card-top) 0%, var(--card) 100%);
}

.avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 68px;
  height: 68px;
  border-radius: 50%;
  background: linear-gradient(135deg, #3b82f6, #06b6d4);
  color: #fff;
  font-size: 22px;
  font-weight: 700;
  object-fit: cover;
  box-shadow: 0 0 0 3px var(--tint-2);
}

.who {
  flex: 1;
  min-width: 0;
}

.who h2 {
  font-size: 19px;
  font-weight: 650;
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.who .muted {
  overflow-wrap: anywhere;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--muted);
  font-size: 11.5px;
}

.chip.ok {
  color: var(--ok-text);
  border-color: rgba(74, 222, 128, 0.3);
}

.chip.accent {
  color: var(--primary);
  border-color: var(--primary-border);
  background: var(--primary-soft);
}

.facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px 20px;
  margin: 0;
}

.facts .wide {
  grid-column: 1 / -1;
}

.facts dt {
  font-size: 12px;
  color: var(--muted);
}

.facts dd {
  margin: 3px 0 0;
  font-size: 14px;
}

.wrap {
  overflow-wrap: anywhere;
}

.idrow {
  display: flex;
  align-items: center;
  gap: 10px;
}

.idrow code {
  flex: 1;
  min-width: 0;
  padding: 7px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg);
  font-family: var(--font-mono);
  font-size: 12.5px;
  overflow-wrap: anywhere;
}

.line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 0;
  border-top: 1px solid var(--border);
}

.line:first-of-type {
  padding-top: 0;
  border-top: 0;
}

.name {
  font-size: 14px;
  font-weight: 600;
}

.provider {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.ico {
  display: grid;
  place-items: center;
  flex: none;
  width: 38px;
  height: 38px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: var(--tint-1);
  color: var(--muted);
}

.side {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}

.status {
  padding: 3px 10px;
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--muted);
  font-size: 12px;
}

.status.on {
  color: var(--ok-text);
  border-color: rgba(74, 222, 128, 0.3);
  background: rgba(74, 222, 128, 0.08);
}

.meters {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.meter {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--tint-1);
  transition: border-color 0.15s, background 0.15s;
}

a.meter:hover {
  border-color: var(--border-strong);
  background: var(--tint-2);
}

.m-top {
  display: flex;
  align-items: center;
  gap: 10px;
}

.m-top .ico {
  width: 32px;
  height: 32px;
  border-radius: 9px;
}

.m-label {
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
  font-weight: 600;
}

.m-value {
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.m-hint {
  color: var(--muted);
  font-size: 12px;
}

.bar {
  display: block;
  height: 5px;
  border-radius: 5px;
  background: var(--tint-3);
  overflow: hidden;
}

.bar i {
  display: block;
  height: 100%;
  border-radius: 5px;
  background: var(--primary);
  transition: width 0.3s ease;
}

.meter.warn .bar i {
  background: var(--warn);
}

.meter.full .bar i {
  background: var(--danger-solid);
}

@media (max-width: 900px) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }

  /* Sections en pastilles défilantes, collées sous la barre du haut */
  .tabs {
    position: sticky;
    top: calc(56px + env(safe-area-inset-top));
    z-index: 5;
    flex-direction: row;
    gap: 6px;
    margin: 0 -16px;
    padding: 8px 16px;
    overflow-x: auto;
    scrollbar-width: none;
    background: var(--bg-glass);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
  }

  .tabs::-webkit-scrollbar {
    display: none;
  }

  .tab {
    flex: none;
    height: 36px;
    border: 1px solid var(--border);
    border-radius: 999px;
  }

  .tab.is-active {
    border-color: var(--primary-border);
    background: var(--primary-soft);
  }
}

@media (max-width: 640px) {
  .hero {
    flex-direction: column;
    align-items: flex-start;
  }

  .hero-actions,
  .hero-actions .btn {
    width: 100%;
  }

  .facts,
  .meters {
    grid-template-columns: minmax(0, 1fr);
  }

  .line {
    flex-direction: column;
    align-items: stretch;
  }

  .line > .btn,
  .side {
    justify-content: space-between;
  }

  .line > .btn {
    width: 100%;
  }
}
</style>
