<script setup lang="ts">
import type { ProjectsResponse, Project, WorkspaceUsage } from '~/types/project'
import type { DeploymentSummary } from '~/types/deployment'
import type { OverviewResponse } from '~/types/overview'

const { isLoaded, isSignedIn } = useAuth()
const { user } = useUser()

useHead({
  title: () => (isSignedIn.value ? 'Overview · Deplay' : 'Deplay'),
})

interface ServiceItem {
  id: string
  name: string
  state: string
}

interface ServicesResponse {
  available: boolean
  services: ServiceItem[]
}

const REFRESH_MS = 30_000

const projects = ref<Project[]>([])
const usage = ref<WorkspaceUsage | null>(null)
const deployments = ref<DeploymentSummary[]>([])
const services = ref<ServiceItem[]>([])
const servicesAvailable = ref(true)
const overview = ref<OverviewResponse | null>(null)
const loaded = ref(false)
const refreshing = ref(false)
const failedSources = ref<string[]>([])
const updatedAt = ref<Date | null>(null)
let timer: ReturnType<typeof setInterval> | undefined

async function load() {
  if (!isSignedIn.value || refreshing.value) return
  refreshing.value = true
  // Sources indépendantes : une panne de l'une n'empêche pas d'afficher les autres
  const [projectsResult, deploymentsResult, servicesResult, overviewResult] = await Promise.allSettled([
    $fetch<ProjectsResponse>('/api/projects'),
    $fetch<{ deployments: DeploymentSummary[] }>('/api/deployments'),
    $fetch<ServicesResponse>('/api/services'),
    $fetch<OverviewResponse>('/api/overview'),
  ])
  const failed: string[] = []
  if (projectsResult.status === 'fulfilled') {
    projects.value = projectsResult.value.projects
    usage.value = projectsResult.value.usage
  } else failed.push('projects')
  if (deploymentsResult.status === 'fulfilled') deployments.value = deploymentsResult.value.deployments
  else failed.push('deployments')
  if (servicesResult.status === 'fulfilled') {
    services.value = servicesResult.value.services
    servicesAvailable.value = servicesResult.value.available
  } else failed.push('services')
  if (overviewResult.status === 'fulfilled') overview.value = overviewResult.value
  else failed.push('statistics')
  failedSources.value = failed
  if (failed.length < 4) updatedAt.value = new Date()
  loaded.value = true
  refreshing.value = false
}

watch(isSignedIn, (signedIn) => {
  if (signedIn) load()
})

// Visiteur non connecté : en production la landing est sur un autre domaine, la plateforme renvoie vers la connexion.
// En développement, le serveur sert la landing sur « / » (server/middleware/landing.ts) : on la recharge.
const RELOAD_KEY = 'deplay:landing-reload'
watch(
  () => isLoaded.value && !isSignedIn.value,
  (signedOut) => {
    if (!signedOut || !import.meta.client) return
    if (!import.meta.dev) {
      navigateTo('/sign-in', { replace: true })
      return
    }
    let last = 0
    try { last = Number(sessionStorage.getItem(RELOAD_KEY) || 0) } catch {}
    if (Date.now() - last < 10_000) {
      navigateTo('/sign-in', { replace: true })
      return
    }
    try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())) } catch {}
    window.location.replace('/')
  },
  { immediate: true },
)

onMounted(() => {
  load()
  timer = setInterval(load, REFRESH_MS)
})
onBeforeUnmount(() => clearInterval(timer))

const firstName = computed(() => user.value?.firstName ?? '')
const greeting = computed(() => {
  const hour = new Date().getHours()
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
})
const { lang: prefLang } = usePrefs()
const today = computed(() => new Date().toLocaleDateString(prefLang.value === 'fr' ? 'fr-FR' : undefined, { weekday: 'long', month: 'long', day: 'numeric' }))
const updatedLabel = computed(() => (updatedAt.value ? updatedAt.value.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''))

// ───────────── chiffres ─────────────

const websites = computed(() => projects.value.filter((item) => item.type === 'website'))
const webServices = computed(() => projects.value.filter((item) => item.type === 'webservice'))
const downIds = computed(() => new Set((overview.value?.health.items ?? []).filter((item) => item.state === 'down').map((item) => item.projectId)))
// « En ligne » = publié et pas en panne d'après la surveillance
const liveWebsites = computed(() => websites.value.filter((item) => item.status === 'live' && !downIds.value.has(item.id)).length)
const stateOfService = computed(() => new Map(services.value.map((item) => [item.id, item.state])))
const runningServices = computed(() => webServices.value.filter((item) => stateOfService.value.get(item.id) === 'running' && !downIds.value.has(item.id)).length)

const visitsSeries = computed(() => (overview.value?.days ?? []).map((day) => day.visits))
const storagePercent = computed(() => usage.value?.usedPercent ?? null)
const storageLabel = computed(() => usage.value?.items.find((item) => item.label === 'Storage')?.value ?? '')

// ───────────── à traiter ─────────────

interface Alert {
  key: string
  tone: 'danger' | 'warn' | 'info'
  text: string
  note: string
  to: string
}

const projectName = (id: string) => projects.value.find((item) => item.id === id)?.name ?? ''

function duration(iso: string | null) {
  if (!iso) return ''
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000))
  if (minutes < 60) return `${minutes} min`
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h`
  return `${Math.floor(minutes / 1440)} d`
}

const alerts = computed<Alert[]>(() => {
  const list: Alert[] = []
  const data = overview.value

  for (const item of data?.health.items ?? []) {
    if (item.state === 'down') list.push({ key: `down-${item.projectId}`, tone: 'danger', text: `${item.name} is down`, note: `for ${duration(item.downSince)}${item.lastError ? ` · ${item.lastError}` : ''}`, to: `/projects/${item.projectId}?panel=uptime` })
  }

  // Un build raté ne compte que s'il est le dernier du projet : une version publiée depuis règle le problème
  const byId = new Map(deployments.value.map((item) => [item.id, item]))
  for (const last of data?.deployments.latest ?? []) {
    if (last.status !== 'failed' || !projectName(last.projectId)) continue
    list.push({ key: `build-${last.id}`, tone: 'danger', text: `Last build failed for ${projectName(last.projectId)}`, note: byId.get(last.id)?.createdLabel ?? 'logs', to: `/deployments/${last.id}` })
  }

  for (const project of projects.value) {
    if (project.status === 'suspended') list.push({ key: `susp-${project.id}`, tone: 'danger', text: `${project.name} is suspended`, note: project.suspendedReason || 'by the administration', to: `/projects/${project.id}` })
    else if (project.status === 'attention') list.push({ key: `att-${project.id}`, tone: 'warn', text: `${project.name} needs attention`, note: 'open', to: `/projects/${project.id}` })
  }

  if (servicesAvailable.value) {
    for (const project of webServices.value) {
      const state = stateOfService.value.get(project.id)
      // Un service jamais publié ou en cours de build n'est pas « arrêté »
      if (project.status === 'live' && state && state !== 'running') list.push({ key: `svc-${project.id}`, tone: 'warn', text: `${project.name} is not running`, note: 'logs', to: `/logs?project=${project.id}` })
    }
  } else if (webServices.value.length) {
    list.push({ key: 'podman', tone: 'warn', text: 'The state of your web services cannot be read right now', note: 'retrying', to: '/webservices' })
  }

  for (const domain of data?.domains.problems ?? []) list.push({ key: `dom-${domain.id}`, tone: 'warn', text: `Domain ${domain.domain} has a problem`, note: domain.detail || 'open', to: `/projects/${domain.projectId}?panel=domains` })
  for (const domain of data?.domains.expiring ?? []) list.push({ key: `cert-${domain.id}`, tone: 'warn', text: `The certificate of ${domain.domain} expires in ${domain.daysLeft} day${domain.daysLeft === 1 ? '' : 's'}`, note: 'renewal failed', to: `/projects/${domain.projectId}?panel=domains` })
  for (const job of data?.cron.failing ?? []) list.push({ key: `cron-${job.id}`, tone: 'warn', text: `Scheduled task “${job.name}” is failing on ${job.projectName}`, note: `${job.failures} in a row`, to: `/projects/${job.projectId}?panel=cron` })

  const published = projects.value.some((item) => item.type === 'website' || item.type === 'webservice')
  if (data && published && !data.notifications.active) list.push({ key: 'notify', tone: 'info', text: 'Nobody is told when a build fails or a site goes down', note: 'turn on notifications', to: '/settings?tab=notifications' })

  const order = { danger: 0, warn: 1, info: 2 }
  return list.sort((a, b) => order[a.tone] - order[b.tone])
})

const ALERTS_SHOWN = 5
const showAllAlerts = ref(false)
const shownAlerts = computed(() => (showAllAlerts.value ? alerts.value : alerts.value.slice(0, ALERTS_SHOWN)))

const issues = computed(() => alerts.value.filter((item) => item.tone !== 'info').length)
const status = computed(() => {
  if (!loaded.value) return { tone: 'idle', label: 'Checking…' }
  if (failedSources.value.length === 4) return { tone: 'danger', label: 'Cannot reach the server' }
  if (alerts.value.some((item) => item.tone === 'danger')) return { tone: 'danger', label: `${issues.value} issue${issues.value === 1 ? '' : 's'} to fix` }
  if (issues.value) return { tone: 'warn', label: `${issues.value} warning${issues.value === 1 ? '' : 's'}` }
  return { tone: 'ok', label: projects.value.length ? 'Everything is running' : 'Ready' }
})

const STATUS_TEXT: Record<string, string> = { deployed: 'Deployed', failed: 'Failed', building: 'Building' }

const newItems = [
  { label: 'Website', text: 'Deploy a static or server-rendered site from Git.', to: '/new/website', icon: 'globe' },
  { label: 'Web Service', text: 'Run a long-lived API or background process.', to: '/new/website?type=webservice', icon: 'server' },
  { label: 'Shell', text: 'A terminal on a permanent workspace.', to: '/new/shell', icon: 'terminal' },
  { label: 'Bucket', text: 'Store files and browse them.', to: '/new/bucket', icon: 'database' },
] as const

const checklistDone = ref(false)
</script>

<template>
  <div v-if="isSignedIn" class="page">
    <header class="head">
      <div>
        <p class="label">{{ today }}</p>
        <h1>{{ $t(greeting) }}<template v-if="firstName">, <span class="name">{{ firstName }}</span></template></h1>
      </div>
      <div class="head-side">
        <span class="status" :class="`is-${status.tone}`"><span class="sdot" /> {{ $t(status.label) }}</span>
        <button type="button" class="refresh" :disabled="refreshing" :title="updatedLabel ? `Updated ${updatedLabel}` : 'Refresh'" :aria-label="$t('Refresh')" @click="load">
          <AppIcon name="refresh" :size="14" :class="{ spin: refreshing }" />
          <span v-if="updatedLabel" class="mono">{{ updatedLabel }}</span>
        </button>
      </div>
    </header>

    <p v-if="loaded && failedSources.length" class="banner" role="status">
      <AppIcon name="alert" :size="14" />
      {{ failedSources.length === 4 ? $t('The server did not answer.') : $t('Could not load: {0}.', [failedSources.join(', ')]) }} {{ $t('The numbers below may be incomplete. Retrying every 30 seconds.') }}
    </p>

    <!-- Chiffres clés : chaque bloc mène à sa page -->
    <section class="strip" :aria-label="$t('Summary')">
      <NuxtLink to="/websites" class="cell">
        <span class="label">{{ $t('Websites') }}</span>
        <span class="num">{{ loaded ? liveWebsites : '—' }}<small>/{{ websites.length }}</small></span>
        <span class="note" :class="{ bad: websites.length - liveWebsites > 0 && loaded }">{{ loaded ? `${liveWebsites} online` : '' }}{{ loaded && downIds.size ? ` · ${downIds.size} down` : '' }}</span>
      </NuxtLink>
      <NuxtLink to="/webservices" class="cell">
        <span class="label">{{ $t('Web services') }}</span>
        <span class="num">{{ loaded && (servicesAvailable || !webServices.length) ? runningServices : '—' }}<small>/{{ webServices.length }}</small></span>
        <span class="note">{{ $t(!loaded ? '' : !webServices.length ? 'none yet' : servicesAvailable ? 'running' : 'state unavailable') }}</span>
      </NuxtLink>
      <a class="cell" href="#uptime">
        <span class="label">{{ $t('Uptime · 24 h') }}</span>
        <span class="num">{{ overview?.health.uptimePercent != null ? `${overview.health.uptimePercent}` : '—' }}<small v-if="overview?.health.uptimePercent != null">%</small></span>
        <span class="note">{{ overview?.health.avgLatencyMs != null ? `${overview.health.avgLatencyMs} ms average` : 'no checks yet' }}</span>
      </a>
      <NuxtLink to="/deployments" class="cell">
        <span class="label">{{ $t('Deployments · 14 d') }}</span>
        <span class="num">{{ overview?.deployments.successPercent != null ? overview.deployments.successPercent : '—' }}<small v-if="overview?.deployments.successPercent != null">%</small></span>
        <span class="note" :class="{ bad: (overview?.deployments.failed ?? 0) > 0 }">{{ overview ? `${overview.deployments.deployed} ok · ${overview.deployments.failed} failed` : '' }}</span>
      </NuxtLink>
      <NuxtLink to="/usage" class="cell">
        <span class="label">{{ $t('Visits · 14 d') }}</span>
        <span class="num">{{ overview ? overview.traffic.visits.toLocaleString() : '—' }}</span>
        <span class="spark" aria-hidden="true"><ProjectSparkline v-if="visitsSeries.some((value) => value > 0)" :points="visitsSeries" color="#3b82f6" /></span>
        <span v-if="!visitsSeries.some((value) => value > 0)" class="note">{{ overview ? `${overview.traffic.requests.toLocaleString()} requests` : '' }}</span>
      </NuxtLink>
      <NuxtLink to="/usage" class="cell">
        <span class="label">{{ $t('Storage') }}</span>
        <span class="num">{{ storagePercent !== null ? storagePercent : '—' }}<small v-if="storagePercent !== null">%</small></span>
        <span v-if="storagePercent !== null" class="meter" :class="{ warn: storagePercent >= 75, bad: storagePercent >= 90 }"><span :style="{ width: `${Math.max(storagePercent > 0 ? 2 : 0, storagePercent)}%` }" /></span>
        <span class="note">{{ storageLabel }}</span>
      </NuxtLink>
    </section>

    <!-- À traiter d'abord : n'apparaît que s'il y a quelque chose -->
    <section v-if="alerts.length" class="alerts" :aria-label="$t('Needs attention')">
      <p class="label alerts-title">{{ $t('Needs attention') }} <span>{{ alerts.length }}</span></p>
      <NuxtLink v-for="item in shownAlerts" :key="item.key" :to="item.to" class="alert" :class="`is-${item.tone}`">
        <span class="sdot" />
        <span class="alert-text">{{ $t(item.text) }}</span>
        <span class="muted note-text">{{ $t(item.note) }}</span>
        <AppIcon name="arrowRight" :size="13" />
      </NuxtLink>
      <button v-if="alerts.length > ALERTS_SHOWN" type="button" class="alerts-more" @click="showAllAlerts = !showAllAlerts">
        {{ showAllAlerts ? 'Show fewer' : `Show ${alerts.length - ALERTS_SHOWN} more` }}
      </button>
    </section>

    <section v-if="loaded && !projects.length && !failedSources.includes('projects')" class="start card">
      <div>
        <h2>{{ $t('Publish your first project') }}</h2>
        <p class="muted">{{ $t('Pick what you want to run. You get a public address in under a minute.') }}</p>
      </div>
      <div class="start-grid">
        <NuxtLink v-for="item in newItems" :key="item.label" :to="item.to" class="start-item">
          <AppIcon :name="item.icon" :size="18" />
          <strong>{{ $t(item.label) }}</strong>
          <span>{{ $t(item.text) }}</span>
        </NuxtLink>
      </div>
    </section>

    <template v-if="projects.length">
      <div v-if="overview" class="grid two">
        <OverviewTraffic :days="overview.days" :traffic="overview.traffic" />
        <OverviewDeploys :days="overview.days" :deployments="overview.deployments" />
      </div>

      <div class="grid wide">
        <OverviewProjects :projects="projects" :health="overview?.health.items ?? []" />

        <section class="card panel feed-panel">
          <header class="panel-head">
            <p class="label">{{ $t('Activity') }}</p>
            <NuxtLink to="/deployments" class="link">{{ $t('See all') }}</NuxtLink>
          </header>
          <ol v-if="deployments.length" class="feed">
            <li v-for="item in deployments.slice(0, 8)" :key="item.id">
              <NuxtLink :to="item.projectId ? `/projects/${item.projectId}` : `/deployments/${item.id}`" class="event">
                <span class="sdot" :class="`is-${item.status}`" />
                <span class="event-text">
                  <strong>{{ item.projectName }}</strong>
                  <span class="muted mono">{{ $t(STATUS_TEXT[item.status] ?? item.status) }} · {{ item.branch || $t("upload") }}</span>
                </span>
                <span class="when mono">{{ item.createdLabel }}</span>
              </NuxtLink>
            </li>
          </ol>
          <p v-else class="empty">{{ $t('No deployments yet.') }}</p>
        </section>
      </div>

      <div id="uptime" class="grid wide">
        <OverviewHealth v-if="overview" :health="overview.health" />
        <OverviewResources :quotas="overview?.quotas ?? null" :usage="usage" />
      </div>
    </template>

    <GettingStarted v-if="loaded && !checklistDone" :project-count="projects.length" @done="checklistDone = $event" />
  </div>
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-width: 1180px;
  margin: 0 auto;
}

.head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 16px;
}

h1 {
  margin-top: 6px;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.15;
}

h1 .name {
  background: linear-gradient(90deg, var(--primary-text), #22d3ee);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

h2 {
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.muted {
  color: var(--muted);
  font-size: 13px;
}

.mono {
  font-family: var(--font-mono);
}

.head-side {
  display: flex;
  align-items: center;
  gap: 10px;
}

.status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--muted);
}

.status .sdot {
  background: var(--subtle);
}

.status.is-ok {
  color: var(--ok);
  border-color: rgba(34, 199, 138, 0.3);
}

.status.is-ok .sdot {
  background: var(--ok);
  box-shadow: 0 0 8px rgba(34, 199, 138, 0.55);
}

.status.is-warn {
  color: var(--warn);
  border-color: rgba(245, 158, 11, 0.35);
}

.status.is-warn .sdot {
  background: var(--warn);
}

.status.is-danger {
  color: var(--danger);
  border-color: rgba(248, 113, 113, 0.4);
}

.status.is-danger .sdot {
  background: var(--danger);
}

.refresh {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--muted);
  font-size: 11.5px;
  cursor: pointer;
}

.refresh:hover:not(:disabled) {
  background: var(--card-hover);
  color: var(--text);
}

.spin {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border: 1px solid rgba(245, 158, 11, 0.35);
  border-radius: var(--radius);
  background: rgba(245, 158, 11, 0.06);
  color: var(--warn);
  font-size: 13px;
}

/* Chiffres clés : une ligne, des filets, aucune carte */
.strip {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: linear-gradient(180deg, var(--card-top), var(--card));
  box-shadow: inset 0 1px 0 var(--tint-1);
}

.cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 16px 18px;
  transition: background 0.15s;
}

.cell + .cell {
  border-left: 1px solid var(--border);
}

.cell:hover {
  background: var(--card-hover);
}

.cell:first-child {
  border-radius: var(--radius-lg) 0 0 var(--radius-lg);
}

.cell:last-child {
  border-radius: 0 var(--radius-lg) var(--radius-lg) 0;
}

.cell .label {
  font-size: 10px;
  white-space: nowrap;
}

.num {
  font-size: 28px;
  font-weight: 700;
  letter-spacing: -0.03em;
  line-height: 1.1;
}

.num small {
  font-size: 14px;
  font-weight: 500;
  color: var(--subtle);
}

.note {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--subtle);
  min-height: 14px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.note.bad {
  color: var(--danger);
}

.spark {
  display: block;
  height: 22px;
  overflow: hidden;
}

.spark :deep(.sparkline) {
  height: 22px;
}

.meter {
  height: 4px;
  margin: 6px 0 2px;
  border-radius: 2px;
  background: var(--border);
  overflow: hidden;
}

.meter span {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--primary);
}

.meter.warn span {
  background: var(--warn);
}

.meter.bad span {
  background: var(--danger);
}

/* À traiter */
.alerts {
  display: flex;
  flex-direction: column;
  border: 1px solid rgba(245, 158, 11, 0.28);
  border-radius: var(--radius-lg);
  background: rgba(245, 158, 11, 0.04);
  overflow: hidden;
}

.alerts-title {
  padding: 10px 16px 6px;
  font-size: 10.5px;
  color: var(--warn);
}

.alerts-title span {
  margin-left: 6px;
  color: var(--subtle);
}

.alert {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  font-size: 13.5px;
  color: var(--muted);
  border-top: 1px solid rgba(245, 158, 11, 0.14);
}

.alert:hover {
  background: var(--tint-1);
  color: var(--text);
}

.alerts-more {
  height: 36px;
  border: 0;
  border-top: 1px solid rgba(245, 158, 11, 0.14);
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}

.alerts-more:hover {
  background: var(--tint-1);
  color: var(--text);
}

.alert-text {
  flex: 1;
  min-width: 0;
  color: var(--text);
  font-weight: 500;
}

.note-text {
  font-size: 12px;
  max-width: 38%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.alert.is-danger .sdot {
  background: var(--danger);
  box-shadow: 0 0 8px rgba(248, 113, 113, 0.45);
}

.alert.is-warn .sdot {
  background: var(--warn);
  box-shadow: 0 0 8px rgba(245, 158, 11, 0.45);
}

.alert.is-info .sdot {
  background: var(--primary);
}

/* Pastille d'état, la même partout */
.sdot {
  width: 8px;
  height: 8px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--subtle);
}

.sdot.is-deployed {
  background: var(--ok);
  box-shadow: 0 0 8px rgba(34, 199, 138, 0.55);
}

.sdot.is-building {
  background: var(--primary);
  box-shadow: 0 0 8px rgba(59, 130, 246, 0.7);
  animation: blink 1.4s ease-in-out infinite;
}

.sdot.is-failed {
  background: var(--danger);
}

@keyframes blink {
  50% {
    opacity: 0.25;
  }
}

/* Première visite */
.start {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 22px;
}

.start-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.start-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--muted);
  font-size: 12.5px;
  transition: background 0.12s, border-color 0.12s;
}

.start-item:hover {
  background: var(--card-hover);
  border-color: var(--primary-border);
}

.start-item strong {
  color: var(--text);
  font-size: 14px;
}

.start-item svg {
  color: var(--primary);
}

.grid {
  display: grid;
  gap: 20px;
  align-items: stretch;
}

.grid.two {
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
}

.grid.wide {
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
}

.panel {
  padding: 0;
  overflow: hidden;
}

.panel-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px 13px;
  border-bottom: 1px solid var(--border);
}

.link {
  font-size: 12px;
  color: var(--muted);
}

.link:hover {
  color: var(--text);
}

.feed {
  margin: 0;
  padding: 0;
  list-style: none;
}

.feed li + li {
  border-top: 1px solid var(--border);
}

.event {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 20px;
  transition: background 0.12s;
}

.event:hover {
  background: var(--card-hover);
}

.event-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.event-text strong {
  font-size: 13.5px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.event-text .muted {
  font-size: 11.5px;
}

.when {
  font-size: 11.5px;
  color: var(--subtle);
  white-space: nowrap;
}

.empty {
  padding: 24px 20px;
  color: var(--muted);
  font-size: 13px;
}

@media (max-width: 1100px) {
  .strip {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .cell:nth-child(4) {
    border-left: 0;
  }

  .cell:nth-child(n + 4) {
    border-top: 1px solid var(--border);
  }

  .cell:first-child {
    border-radius: var(--radius-lg) 0 0 0;
  }

  .cell:nth-child(3) {
    border-radius: 0 var(--radius-lg) 0 0;
  }

  .cell:nth-child(4) {
    border-radius: 0 0 0 var(--radius-lg);
  }

  .cell:last-child {
    border-radius: 0 0 var(--radius-lg) 0;
  }
}

@media (max-width: 900px) {
  .grid.two,
  .grid.wide {
    grid-template-columns: minmax(0, 1fr);
  }

  .start-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .note-text {
    display: none;
  }
}

@media (max-width: 640px) {
  .strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .cell {
    border-radius: 0 !important;
    border-left: 0 !important;
    border-top: 0 !important;
  }

  .cell:nth-child(even) {
    border-left: 1px solid var(--border) !important;
  }

  .cell:nth-child(n + 3) {
    border-top: 1px solid var(--border) !important;
  }

  .cell:first-child {
    border-top-left-radius: var(--radius-lg) !important;
  }

  .cell:nth-child(2) {
    border-top-right-radius: var(--radius-lg) !important;
  }

  .cell:nth-last-child(2) {
    border-bottom-left-radius: var(--radius-lg) !important;
  }

  .cell:last-child {
    border-bottom-right-radius: var(--radius-lg) !important;
  }

  .head-side {
    width: 100%;
    justify-content: space-between;
  }
}
</style>
