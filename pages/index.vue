<script setup lang="ts">
import type { ProjectsResponse, Project } from '~/types/project'
import type { DeploymentSummary } from '~/types/deployment'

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
const deployments = ref<DeploymentSummary[]>([])
const services = ref<ServiceItem[]>([])
const loaded = ref(false)
let timer: ReturnType<typeof setInterval> | undefined

async function load() {
  if (!isSignedIn.value) return
  // Trois sources indépendantes : une panne de l'une n'empêche pas d'afficher les autres
  const [projectsResult, deploymentsResult, servicesResult] = await Promise.allSettled([
    $fetch<ProjectsResponse>('/api/projects'),
    $fetch<{ deployments: DeploymentSummary[] }>('/api/deployments'),
    $fetch<ServicesResponse>('/api/services'),
  ])
  if (projectsResult.status === 'fulfilled') projects.value = projectsResult.value.projects
  if (deploymentsResult.status === 'fulfilled') deployments.value = deploymentsResult.value.deployments
  if (servicesResult.status === 'fulfilled') services.value = servicesResult.value.services
  loaded.value = true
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

const copied = ref(false)
async function copyCli() {
  try {
    await navigator.clipboard.writeText('npx deplay-cli deploy')
    copied.value = true
    setTimeout(() => { copied.value = false }, 1500)
  } catch {}
}

const firstName = computed(() => user.value?.firstName ?? '')
const greeting = computed(() => {
  const hour = new Date().getHours()
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
})
const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })

// Sites et web services, séparés comme dans leurs pages
const websites = computed(() => projects.value.filter((item) => item.type === 'website'))
const webServices = computed(() => projects.value.filter((item) => item.type === 'webservice'))
const liveWebsites = computed(() => websites.value.filter((item) => item.status === 'live').length)
const runningServices = computed(() => services.value.filter((item) => item.state === 'running').length)

const attentionProjects = computed(() => projects.value.filter((item) => item.status === 'attention'))
const failedDeployments = computed(() => deployments.value.filter((item) => item.status === 'failed').slice(0, 5))
const stoppedServices = computed(() => services.value.filter((item) => item.state !== 'running'))
const attentionTotal = computed(() => failedDeployments.value.length + stoppedServices.value.length + attentionProjects.value.length)
</script>

<template>
  <div v-if="isSignedIn" class="page">
    <header class="head">
      <div>
        <p class="label">{{ today }}</p>
        <h1>{{ greeting }}<template v-if="firstName">, <span class="name">{{ firstName }}</span></template></h1>
      </div>
      <div class="head-actions">
        <NuxtLink to="/new/website?type=webservice" class="btn">New web service</NuxtLink>
        <NuxtLink to="/new/website" class="btn btn-primary">
          <AppIcon name="plus" :size="14" />
          New website
        </NuxtLink>
      </div>
    </header>

    <!-- État du compte en une ligne : chaque bloc mène à sa page -->
    <section class="strip" aria-label="Summary">
      <NuxtLink to="/websites" class="cell">
        <span class="label">Websites</span>
        <span class="num">{{ liveWebsites }}<small>/{{ websites.length }}</small></span>
        <span class="note">live</span>
      </NuxtLink>
      <NuxtLink to="/webservices" class="cell">
        <span class="label">Web services</span>
        <span class="num">{{ runningServices }}<small>/{{ webServices.length }}</small></span>
        <span class="note">running</span>
      </NuxtLink>
      <NuxtLink to="/deployments" class="cell">
        <span class="label">Deployments</span>
        <span class="num">{{ deployments.length }}</span>
        <span class="note" :class="{ bad: failedDeployments.length }">{{ failedDeployments.length }} failed</span>
      </NuxtLink>
      <NuxtLink to="/usage" class="cell">
        <span class="label">Projects</span>
        <span class="num">{{ projects.length }}</span>
        <span class="note">storage and visits</span>
      </NuxtLink>
    </section>

    <!-- À traiter d'abord : n'apparaît que s'il y a quelque chose -->
    <section v-if="attentionTotal" class="alerts" aria-label="Needs attention">
      <NuxtLink v-for="item in failedDeployments" :key="`d-${item.id}`" :to="`/deployments/${item.id}`" class="alert">
        <span class="sdot is-failed" />
        <span class="alert-text">Build failed for <strong>{{ item.projectName }}</strong></span>
        <span class="muted">{{ item.createdLabel }}</span>
        <AppIcon name="arrowRight" :size="13" />
      </NuxtLink>
      <NuxtLink v-for="item in stoppedServices" :key="`s-${item.id}`" :to="`/logs?project=${item.id}`" class="alert">
        <span class="sdot is-warn" />
        <span class="alert-text"><strong>{{ item.name }}</strong> is not running</span>
        <span class="muted">logs</span>
        <AppIcon name="arrowRight" :size="13" />
      </NuxtLink>
      <NuxtLink v-for="item in attentionProjects" :key="`p-${item.id}`" :to="`/projects/${item.id}`" class="alert">
        <span class="sdot is-warn" />
        <span class="alert-text"><strong>{{ item.name }}</strong> needs attention</span>
        <span class="muted">open</span>
        <AppIcon name="arrowRight" :size="13" />
      </NuxtLink>
    </section>

    <!-- Premier lancement : aucun projet, on montre les deux façons de commencer -->
    <section v-if="loaded && !projects.length" class="start">
      <p class="label">Start here</p>
      <h2>Publish your first project.</h2>
      <p class="muted">Import a repository, upload a folder, or deploy from your terminal.</p>

      <div class="term">
        <div class="term-bar"><i /><i /><i /><span>terminal</span></div>
        <button type="button" class="term-line" @click="copyCli">
          <span class="prompt">$</span>
          <code>npx deplay-cli deploy</code>
          <span class="copy" :class="{ done: copied }">
            <AppIcon :name="copied ? 'check' : 'copy'" :size="14" />
          </span>
        </button>
      </div>

      <div class="start-actions">
        <NuxtLink to="/new/website" class="btn btn-primary">Import a repository or folder</NuxtLink>
        <NuxtLink to="/settings" class="btn">Create a CLI token</NuxtLink>
      </div>
    </section>

    <div v-else class="grid">
      <section class="panel">
        <header class="panel-head">
          <p class="label">Projects</p>
          <NuxtLink v-if="projects.length > 8" to="/websites" class="link">See all</NuxtLink>
        </header>
        <div v-if="projects.length" class="table" role="table">
          <NuxtLink
            v-for="project in projects.slice(0, 8)"
            :key="project.id"
            :to="`/projects/${project.id}`"
            class="row"
            role="row"
          >
            <span class="sdot" :class="`is-${project.status}`" :title="project.status" />
            <span class="name">{{ project.name }}</span>
            <span class="kind mono">{{ project.type === 'webservice' ? 'service' : 'site' }}</span>
            <span class="url mono">{{ project.url ? project.url.replace(/^https?:\/\//, '') : '—' }}</span>
            <span class="when mono">{{ project.updatedLabel }}</span>
          </NuxtLink>
        </div>
        <p v-else class="empty">Loading…</p>
      </section>

      <section class="panel">
        <header class="panel-head">
          <p class="label">Activity</p>
          <NuxtLink to="/deployments" class="link">See all</NuxtLink>
        </header>
        <ol v-if="deployments.length" class="feed">
          <li v-for="item in deployments.slice(0, 8)" :key="item.id">
            <NuxtLink :to="item.projectId ? `/projects/${item.projectId}` : `/deployments/${item.id}`" class="event">
              <span class="sdot" :class="`is-${item.status}`" />
              <span class="event-text">
                <strong>{{ item.projectName }}</strong>
                <span class="muted mono">{{ item.branch || 'upload' }}</span>
              </span>
              <span class="when mono">{{ item.createdLabel }}</span>
            </NuxtLink>
          </li>
        </ol>
        <p v-else class="empty">No deployments yet.</p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: 28px;
  max-width: 1080px;
  margin: 0 auto;
}

.head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 16px;
}

h1 .name {
  background: linear-gradient(90deg, #7db0ff, #22d3ee);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

h1 {
  margin-top: 6px;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.15;
}

h2 {
  margin-top: 10px;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.head-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.muted {
  color: var(--muted);
  font-size: 13px;
}

/* Bandeau de chiffres : une ligne, des filets, aucune carte */
.strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: linear-gradient(180deg, #0d0d10, var(--card));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.035);
}

.cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 16px 20px;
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

.label {
  font-size: 10.5px;
}

.num {
  font-size: 32px;
  font-weight: 700;
  letter-spacing: -0.03em;
  line-height: 1.1;
}

.num small {
  font-size: 15px;
  font-weight: 500;
  color: var(--subtle);
}

.note {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--subtle);
}

.note.bad {
  color: var(--danger);
}

.alerts {
  display: flex;
  flex-direction: column;
  border: 1px solid rgba(245, 158, 11, 0.28);
  border-radius: var(--radius-lg);
  background: rgba(245, 158, 11, 0.04);
}

.alert {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 16px;
  font-size: 13.5px;
  color: var(--muted);
}

.alert + .alert {
  border-top: 1px solid rgba(245, 158, 11, 0.16);
}

.alert:hover {
  color: var(--text);
}

.alert-text {
  flex: 1;
  min-width: 0;
}

.alert strong {
  color: var(--text);
  font-weight: 600;
}

/* Pastille d'état, la même partout */
.sdot {
  width: 8px;
  height: 8px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--subtle);
}

.sdot.is-live,
.sdot.is-deployed {
  background: var(--ok);
  box-shadow: 0 0 8px rgba(34, 199, 138, 0.55);
}

.sdot.is-building {
  background: var(--primary);
  animation: blink 1.4s ease-in-out infinite;
}

.sdot.is-building {
  box-shadow: 0 0 8px rgba(59, 130, 246, 0.7);
}

.sdot.is-attention,
.sdot.is-warn {
  background: var(--warn);
  box-shadow: 0 0 8px rgba(245, 158, 11, 0.45);
}

.sdot.is-failed {
  background: var(--danger);
}

@keyframes blink {
  50% {
    opacity: 0.25;
  }
}

.grid {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

.panel {
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card);
  overflow: hidden;
}

.panel-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 13px 18px;
  border-bottom: 1px solid var(--border);
}

.link {
  font-size: 12px;
  color: var(--muted);
}

.link:hover {
  color: var(--text);
}

.row {
  display: grid;
  grid-template-columns: 8px minmax(0, 1.1fr) 56px minmax(0, 1.2fr) 76px;
  align-items: center;
  gap: 14px;
  padding: 12px 18px;
  transition: background 0.12s;
}

.row + .row,
.event + .event {
  border-top: 1px solid var(--border);
}

.feed {
  margin: 0;
  padding: 0;
  list-style: none;
}

.feed li + li {
  border-top: 1px solid var(--border);
}

.row:hover,
.event:hover {
  background: var(--card-hover);
}

.name {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kind,
.url,
.when {
  font-size: 11.5px;
  color: var(--subtle);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.url {
  color: var(--muted);
}

.when {
  text-align: right;
}

.event {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 18px;
  transition: background 0.12s;
}

.event-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.event-text strong {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.event-text .muted {
  font-size: 11.5px;
}

.empty {
  padding: 28px 18px;
  color: var(--muted);
  font-size: 13px;
}

/* Premier lancement */
.start {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 36px 36px 32px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background:
    radial-gradient(90% 120% at 0% 0%, rgba(59, 130, 246, 0.07), transparent 60%),
    var(--card);
}

.start .muted {
  margin-top: 6px;
}

.term {
  width: min(480px, 100%);
  margin-top: 22px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  background: #050506;
  overflow: hidden;
}

.term-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 12px;
  border-bottom: 1px solid var(--border);
}

.term-bar i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #ff5f57;
}

.term-bar i:nth-child(2) {
  background: #febc2e;
}

.term-bar i:nth-child(3) {
  background: #28c840;
}

.term-bar span {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--subtle);
}

.term-line {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 14px 14px;
  text-align: left;
  font-family: var(--font-mono);
  font-size: 13px;
}

.prompt {
  color: var(--subtle);
}

.term-line code {
  flex: 1;
}

.copy {
  color: var(--subtle);
  transition: color 0.15s;
}

.term-line:hover .copy {
  color: var(--text);
}

.copy.done {
  color: var(--ok);
}

.start-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 22px;
}

@media (max-width: 900px) {
  .grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .cell:nth-child(3) {
    border-left: 0;
  }

  .cell:nth-child(n + 3) {
    border-top: 1px solid var(--border);
  }

  .kind,
  .url {
    display: none;
  }

  .row {
    grid-template-columns: 8px minmax(0, 1fr) 76px;
  }
}
</style>
