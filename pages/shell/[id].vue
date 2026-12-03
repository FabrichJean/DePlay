<script setup lang="ts">
import type { Project } from '~/types/project'

// Shell d'un projet : un terminal dans un conteneur jetable, avec le dossier de travail permanent du projet.
// Le navigateur demande un billet à l'application, puis parle directement au serveur de shell (WebSocket).
const route = useRoute()
const id = String(route.params.id)
const { isLoaded, isSignedIn } = useAuth()

const { data: project } = await useFetch<Project>(`/api/projects/${id}`, { key: `project:${id}` })
if (!project.value) {
  throw createError({ statusCode: 404, statusMessage: 'Project not found', fatal: true })
}
// Un viewer ne peut pas ouvrir de shell : il reste sur la page du projet
if (project.value.role === 'viewer') {
  await navigateTo(`/projects/${id}`, { replace: true })
}
useHead({ title: () => `Shell · ${project.value?.name ?? 'Project'} · Deplay` })

interface WorkspaceInfo {
  exists: boolean
  bytes: number | null
  inUse: boolean
  source: string
  canApply: boolean
  projectChanged: boolean
  modified: boolean
}
const { data: workspace, refresh: refreshWorkspace } = await useFetch<WorkspaceInfo>(`/api/projects/${id}/workspace`, {
  key: `workspace:${id}`,
  server: false,
  lazy: true,
})

// Liens publics d'aperçu d'un serveur lancé dans le shell (créés et fermés par le serveur de shell, via le WebSocket)
interface PreviewLink { slug: string, port: number, url: string, createdAt: number, warning: boolean, expiresAt: number | null }
interface LinkCheck {
  port: number
  name: string
  portOk: boolean
  portError: string | null
  nameOk: boolean
  nameError: string | null
  url: string | null
  probe: { listening: boolean, status?: number, error?: string }
  ttlOk: boolean
  full: boolean
  alreadyShared: boolean
}
const previewPorts = ref<number[]>([])
const links = ref<PreviewLink[]>([])
const sharePort = ref(3000)
const skipWarning = ref(false)
const canSkipWarning = ref(true)
const linkName = ref('')
const linkTtl = ref<'session' | number>('session')
const linkTtls = ref<number[]>([])
const previewDomain = ref(usePlatformUrls().siteDomain)
// Vérification avant création : nom libre, port partageable, serveur qui répond (demandée au serveur de shell, avec un petit délai de frappe)
const check = ref<LinkCheck | null>(null)
const checking = ref(false)
let checkTimer: ReturnType<typeof setTimeout> | undefined
const shareError = ref('')
const copiedLink = ref('')

const notice = ref('')
const limits = ref<{ idle: number, max: number } | null>(null)
const busy = ref<'' | 'apply' | 'pull' | 'reset' | 'redeploy'>('')
const confirming = ref<'' | 'apply' | 'pull' | 'reset' | 'redeploy'>('')
const workspaceEl = ref<HTMLElement | null>(null)

// Projet Git : mettre le jeton GitHub de l'utilisateur dans le shell pour pouvoir pousser (choix retenu par navigateur, désactivé par défaut)
const gitPush = ref(false)
const gitKey = `deplay:shell-git:${id}`
// Variables d'environnement du projet dans les nouveaux onglets : elles contiennent des secrets, désactivé par défaut
const projectEnv = ref(false)
const envKey = `deplay:shell-env:${id}`
watch(projectEnv, (value) => {
  try { localStorage.setItem(envKey, value ? '1' : '0') } catch { /* stockage indisponible */ }
})
watch(gitPush, (value) => {
  try { localStorage.setItem(gitKey, value ? '1' : '0') } catch { /* stockage indisponible */ }
})

// Onglets : chacun est un terminal (xterm) relié à son propre WebSocket ; le serveur de shell les place dans le même conteneur.
// Les terminaux xterm ne sont pas réactifs : ils vivent dans `runtime`, l'état affiché dans `tabs`.
interface Tab {
  id: number
  title: string
  state: 'connecting' | 'ready' | 'closed'
  reason: string
}
interface TabRuntime {
  term: import('@xterm/xterm').Terminal
  fit: import('@xterm/addon-fit').FitAddon
  el: HTMLElement
  socket: WebSocket | null
}
const MAX_TABS = 6
const tabs = ref<Tab[]>([])
const activeId = ref(0)
const termsEl = ref<HTMLElement | null>(null)
const runtime = new Map<number, TabRuntime>()
let counter = 0
let xterm: { Terminal: typeof import('@xterm/xterm').Terminal, FitAddon: typeof import('@xterm/addon-fit').FitAddon } | null = null
let observer: ResizeObserver | null = null

const activeTab = computed(() => tabs.value.find((tab) => tab.id === activeId.value) ?? null)

function errorMessage(error: unknown, fallback: string): string {
  return (error as { data?: { statusMessage?: string } }).data?.statusMessage ?? fallback
}

async function ticket(withGitPush = false, withProjectEnv = false) {
  return await $fetch<{ ticket: string, url: string, source: string, gitPush: boolean, gitWarning: string | null }>(`/api/projects/${id}/shell`, {
    method: 'POST',
    body: { gitPush: withGitPush, projectEnv: withProjectEnv },
  })
}

const CLOSE_REASONS: Record<number, string> = {
  4401: 'The connection ticket was refused or expired. Open the shell again.',
  4404: 'This project is no longer available.',
  4409: 'A shell is already open on another project of your account.',
  4429: 'The server has too many open shells right now. Try again in a few minutes.',
  4430: 'A session has at most 6 tabs.',
  4500: 'The shell could not be started.',
}

function activate(tabId: number) {
  activeId.value = tabId
  for (const [rid, rt] of runtime) rt.el.style.display = rid === tabId ? 'block' : 'none'
  const rt = runtime.get(tabId)
  nextTick(() => {
    rt?.fit.fit()
    rt?.term.focus()
  })
}

function setState(tab: Tab, state: Tab['state'], reason = '') {
  tab.state = state
  tab.reason = reason
}

// Relie un onglet au serveur de shell : un billet, puis une connexion WebSocket
async function connectTab(tabId: number) {
  const tab = tabs.value.find((t) => t.id === tabId)
  const rt = runtime.get(tabId)
  if (!tab || !rt) return
  if (rt.socket) {
    rt.socket.onclose = null
    rt.socket.close()
    rt.socket = null
  }
  notice.value = ''
  setState(tab, 'connecting')
  rt.term.reset()

  let access: Awaited<ReturnType<typeof ticket>>
  try {
    access = await ticket(project.value?.source === 'git' && gitPush.value, project.value?.type !== 'shell' && projectEnv.value)
  } catch (error) {
    setState(tab, 'closed', errorMessage(error, 'Could not open the shell.'))
    return
  }
  if (!runtime.has(tabId)) return
  if (access.gitWarning) notice.value = access.gitWarning

  const ws = new WebSocket(access.url)
  ws.binaryType = 'arraybuffer'
  rt.socket = ws
  ws.onopen = () => {
    ws.send(JSON.stringify({ t: 'auth', ticket: access.ticket, cols: rt.term.cols, rows: rt.term.rows }))
  }
  ws.onmessage = (event) => {
    if (typeof event.data !== 'string') {
      rt.term.write(new Uint8Array(event.data as ArrayBuffer))
      return
    }
    const message = JSON.parse(event.data) as { t: string, text?: string, idleMinutes?: number, maxMinutes?: number, session?: boolean, previewPorts?: number[], links?: PreviewLink[], canSkipWarning?: boolean, linkTtls?: number[], previewDomain?: string } & Partial<LinkCheck>
    if (message.t === 'msg') rt.term.writeln(`\x1b[2m${message.text}\x1b[0m`)
    else if (message.t === 'ready') {
      setState(tab, 'ready')
      limits.value = { idle: message.idleMinutes ?? 0, max: message.maxMinutes ?? 0 }
      previewPorts.value = message.previewPorts ?? []
      canSkipWarning.value = message.canSkipWarning !== false
      linkTtls.value = message.linkTtls ?? []
      previewDomain.value = message.previewDomain ?? previewDomain.value
      links.value = message.links ?? []
      if (previewPorts.value.length && !previewPorts.value.includes(sharePort.value)) sharePort.value = previewPorts.value[0]
      if (activeId.value === tabId) rt.term.focus()
      refreshWorkspace()
    } else if (message.t === 'links') {
      links.value = message.links ?? []
      shareError.value = ''
    } else if (message.t === 'check-result') {
      // Une réponse en retard (le formulaire a changé entre-temps) est ignorée
      const answer = message as unknown as LinkCheck
      if (answer.port === sharePort.value && answer.name === linkName.value.trim().toLowerCase()) {
        check.value = answer
        checking.value = false
      }
    } else if (message.t === 'share-error') {
      shareError.value = message.text ?? 'Could not create the link.'
    } else if (message.t === 'exit') {
      // L'utilisateur a quitté ce terminal (exit) alors que d'autres restent ouverts : l'onglet disparaît.
      // Si la session entière se termine, l'onglet reste affiché avec son historique.
      if (message.session === false) removeTab(tabId)
      else if (rt.socket === ws) { setState(tab, 'closed', 'The session ended.'); links.value = [] }
    }
  }
  ws.onclose = (event) => {
    if (rt.socket !== ws) return
    rt.socket = null
    if (tab.state !== 'closed' || !tab.reason) setState(tab, 'closed', CLOSE_REASONS[event.code] ?? tab.reason)
    refreshWorkspace()
  }
  ws.onerror = () => {
    if (tab.state === 'connecting') tab.reason = 'Could not reach the shell server.'
  }
}

// Ajoute un onglet (un terminal de plus dans la même session) et s'y connecte
async function newTab() {
  if (!xterm || !termsEl.value || tabs.value.length >= MAX_TABS) return
  const tabId = ++counter
  const el = document.createElement('div')
  el.className = 'term'
  el.style.cssText = 'position:absolute;inset:0;padding:12px 0 8px 14px;display:none'
  termsEl.value.appendChild(el)

  const term = new xterm.Terminal({
    fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace",
    fontSize: 14,
    lineHeight: 1.25,
    cursorBlink: true,
    scrollback: 5000,
    theme: { background: '#08080a', foreground: '#e6e6e9', cursor: '#3b82f6', selectionBackground: 'rgba(59,130,246,0.35)' },
  })
  const fit = new xterm.FitAddon()
  term.loadAddon(fit)
  term.open(el)
  const rt: TabRuntime = { term, fit, el, socket: null }
  runtime.set(tabId, rt)
  term.onData((data) => {
    if (rt.socket?.readyState === WebSocket.OPEN) rt.socket.send(JSON.stringify({ t: 'i', d: data }))
  })
  term.onResize(({ cols, rows }) => {
    if (rt.socket?.readyState === WebSocket.OPEN) rt.socket.send(JSON.stringify({ t: 'r', c: cols, r: rows }))
  })

  tabs.value.push({ id: tabId, title: `Shell ${tabId}`, state: 'connecting', reason: '' })
  activate(tabId)
  await connectTab(tabId)
}

// Ferme un onglet. Fermer le dernier termine la session (le conteneur est supprimé, le dossier de travail reste).
function removeTab(tabId: number) {
  const rt = runtime.get(tabId)
  if (!rt) return
  if (rt.socket) {
    rt.socket.onclose = null
    rt.socket.close()
  }
  rt.term.dispose()
  rt.el.remove()
  runtime.delete(tabId)
  const index = tabs.value.findIndex((tab) => tab.id === tabId)
  tabs.value.splice(index, 1)
  if (activeId.value === tabId) {
    const next = tabs.value[Math.min(index, tabs.value.length - 1)]
    if (next) activate(next.id)
    else activeId.value = 0
  }
  refreshWorkspace()
}

function closeAllTabs() {
  for (const tabId of [...runtime.keys()]) removeTab(tabId)
}

// Bouton de la couche « fermé » : rouvre l'onglet affiché, ou en crée un s'il n'y en a plus
function reopen() {
  if (activeTab.value) connectTab(activeTab.value.id)
  else newTab()
}

// Liens publics : la demande passe par le WebSocket de l'onglet affiché
function sendControl(message: Record<string, unknown>) {
  const socket = runtime.get(activeId.value)?.socket
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
}

function linkRequest() {
  return {
    port: sharePort.value,
    name: linkName.value.trim().toLowerCase(),
    ttl: linkTtl.value,
    warning: !(skipWarning.value && canSkipWarning.value),
  }
}

function runCheck() {
  checking.value = true
  sendControl({ t: 'check', ...linkRequest() })
}

// Chaque changement du formulaire relance la vérification
watch([sharePort, linkName, linkTtl], () => {
  check.value = null
  clearTimeout(checkTimer)
  checkTimer = setTimeout(runCheck, 350)
})
watch(() => activeTab.value?.state, (state) => {
  if (state === 'ready' && previewPorts.value.length) setTimeout(runCheck, 300)
})

const finalUrl = computed(() => check.value?.url ?? (linkName.value.trim() ? `https://${linkName.value.trim().toLowerCase()}.${previewDomain.value}` : `https://sh-<random>.${previewDomain.value}`))
const canCreate = computed(() => Boolean(check.value && check.value.portOk && check.value.nameOk && check.value.ttlOk && !check.value.full && !check.value.alreadyShared))

function createLink() {
  if (!canCreate.value) return
  shareError.value = ''
  sendControl({ t: 'share', ...linkRequest() })
  linkName.value = ''
}

function ttlLabel(minutes: number): string {
  return minutes < 60 ? `${minutes} minutes` : minutes === 60 ? '1 hour' : `${minutes / 60} hours`
}

function expiresIn(link: PreviewLink): string {
  if (!link.expiresAt) return 'until the shell closes'
  const minutes = Math.max(1, Math.round((link.expiresAt - Date.now()) / 60000))
  return `${minutes} min left`
}

async function copyLink(link: PreviewLink) {
  try { await navigator.clipboard.writeText(link.url) } catch { /* presse-papiers indisponible */ }
  copiedLink.value = link.slug
  setTimeout(() => { if (copiedLink.value === link.slug) copiedLink.value = '' }, 1500)
}

// Ouvre une connexion à usage ponctuel (réinitialisation du dossier de travail)
async function oneShot(mode: 'reset'): Promise<boolean> {
  const access = await ticket()
  return await new Promise((resolve) => {
    const ws = new WebSocket(access.url)
    let ok = false
    ws.onopen = () => ws.send(JSON.stringify({ t: 'auth', ticket: access.ticket, mode }))
    ws.onmessage = (event) => {
      if (typeof event.data === 'string' && JSON.parse(event.data).t === mode) ok = true
    }
    ws.onclose = () => resolve(ok)
    ws.onerror = () => resolve(false)
  })
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

async function reset() {
  confirming.value = ''
  busy.value = 'reset'
  notice.value = ''
  closeAllTabs()
  try {
    const ok = await oneShot('reset')
    notice.value = ok ? 'Workspace reset. Open the shell to start from the project again.' : 'Could not reset the workspace.'
  } catch (error) {
    notice.value = errorMessage(error, 'Could not reset the workspace.')
  } finally {
    busy.value = ''
    await refreshWorkspace()
  }
}

// Le serveur de shell retire son verrou un instant après la fermeture de la connexion : on réessaie quelques fois
async function afterClosingShell(request: () => Promise<unknown>) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request()
    } catch (error) {
      if ((error as { statusCode?: number }).statusCode === 409 && attempt < 4 && /Close the shell/.test(errorMessage(error, ''))) {
        await wait(800)
        continue
      }
      throw error
    }
  }
}

async function apply() {
  // Si le projet a changé depuis la dernière synchronisation, l'utilisateur vient de le lire et accepte de l'écraser
  const overwrite = Boolean(workspace.value?.projectChanged)
  confirming.value = ''
  busy.value = 'apply'
  notice.value = ''
  closeAllTabs()
  try {
    await afterClosingShell(() => $fetch(`/api/projects/${id}/workspace/apply`, { method: 'POST', body: { overwrite } }))
    await refreshNuxtData([`project:${id}`, `project-deployment:${id}`, 'projects'])
    await navigateTo(`/projects/${id}`)
  } catch (error) {
    notice.value = errorMessage(error, 'Could not apply the workspace.')
  } finally {
    busy.value = ''
    await refreshWorkspace()
  }
}

// Projet Git : relance le déploiement avec les commits déjà poussés sur GitHub (le shell n'est pas touché jusqu'à la navigation)
async function redeploy() {
  confirming.value = ''
  busy.value = 'redeploy'
  notice.value = ''
  try {
    await $fetch(`/api/projects/${id}/redeploy`, { method: 'POST' })
    await refreshNuxtData([`project:${id}`, `project-deployment:${id}`, 'projects'])
    await navigateTo(`/projects/${id}`)
  } catch (error) {
    notice.value = errorMessage(error, 'Could not start the deployment.')
  } finally {
    busy.value = ''
  }
}

// Bouton « Deploy » en tête de page : demande confirmation dans le panneau du dossier de travail
function startDeploy() {
  confirming.value = project.value?.source === 'git' ? 'redeploy' : 'apply'
  workspaceEl.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

async function pull() {
  confirming.value = ''
  busy.value = 'pull'
  notice.value = ''
  closeAllTabs()
  try {
    await afterClosingShell(() => $fetch(`/api/projects/${id}/workspace/pull`, { method: 'POST' }))
    notice.value = 'The workspace now matches the project’s files. Open the shell to continue.'
  } catch (error) {
    notice.value = errorMessage(error, 'Could not update the workspace from the project.')
  } finally {
    busy.value = ''
    await refreshWorkspace()
  }
}

// « Deploy a folder » : un dossier du dossier de travail (un serveur lancé dans le shell, par exemple) devient un nouveau web service
interface FolderOption {
  path: string
  runtime: 'node' | 'python' | 'docker'
  suggestedName: string
  startCommand: string
  installCommand: string
  buildCommand: string
}
const folderDialog = ref(false)
const folderLoading = ref(false)
const folderSubmitting = ref(false)
const folderError = ref('')
const folderOptions = ref<FolderOption[]>([])
const folderForm = reactive({ path: '', name: '', runtime: 'node', startCommand: '', installCommand: '', buildCommand: '', containerPort: '', copyEnv: true })

function chooseFolder(path: string) {
  const option = folderOptions.value.find((item) => item.path === path)
  if (!option) return
  folderForm.path = option.path
  folderForm.name = option.suggestedName
  folderForm.runtime = option.runtime
  folderForm.startCommand = option.startCommand
  folderForm.installCommand = option.installCommand
  folderForm.buildCommand = option.buildCommand
  folderForm.containerPort = ''
}

async function openFolderDialog() {
  folderDialog.value = true
  folderError.value = ''
  folderLoading.value = true
  try {
    const result = await $fetch<{ folders: FolderOption[] }>(`/api/projects/${id}/workspace/folders`)
    folderOptions.value = result.folders
    if (result.folders.length) chooseFolder(result.folders[0].path)
    else folderError.value = 'No application folder found in the workspace (a folder with a Dockerfile, a package.json, a requirements.txt or a main.py).'
  } catch (error) {
    folderError.value = errorMessage(error, 'Could not read the workspace.')
  } finally {
    folderLoading.value = false
  }
}

async function deployFolder() {
  folderError.value = ''
  folderSubmitting.value = true
  const request = () => $fetch<{ id: string }>(`/api/projects/${id}/workspace/deploy-folder`, {
    method: 'POST',
    body: {
      folder: folderForm.path, name: folderForm.name, runtime: folderForm.runtime, startCommand: folderForm.startCommand,
      installCommand: folderForm.runtime === 'docker' ? '' : folderForm.installCommand, buildCommand: folderForm.runtime === 'docker' ? '' : folderForm.buildCommand,
      ...(folderForm.runtime === 'docker' ? { dockerfile: 'Dockerfile', containerPort: folderForm.containerPort } : {}),
      copyEnv: folderForm.copyEnv,
    },
  })
  try {
    let created: { id: string }
    try {
      created = await request()
    } catch (error) {
      // Les fichiers ne sont lus que shell fermé : on ne ferme les onglets qu'une fois le reste validé par le serveur
      if ((error as { statusCode?: number }).statusCode !== 409 || !/Close the shell/.test(errorMessage(error, ''))) throw error
      closeAllTabs()
      created = await afterClosingShell(request) as { id: string }
    }
    await refreshNuxtData(['projects'])
    await navigateTo(`/projects/${created.id}`)
  } catch (error) {
    folderError.value = errorMessage(error, 'Could not deploy this folder.')
  } finally {
    folderSubmitting.value = false
  }
}

watch(confirming, (value) => {
  if (value) nextTick(() => workspaceEl.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))
})

function formatSize(bytes: number | null): string {
  if (bytes == null) return '—'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  if (bytes < 1024 * 1024 * 1024) return `${Math.round(bytes / (1024 * 1024))} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

onMounted(async () => {
  if (!termsEl.value) return
  await import('@xterm/xterm/css/xterm.css')
  const [{ Terminal }, { FitAddon }] = await Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit')])
  xterm = { Terminal, FitAddon }
  observer = new ResizeObserver(() => runtime.get(activeId.value)?.fit.fit())
  observer.observe(termsEl.value)

  try { gitPush.value = localStorage.getItem(gitKey) === '1'; projectEnv.value = localStorage.getItem(envKey) === '1' } catch { /* stockage indisponible */ }
  if (isSignedIn.value) await newTab()
})

watch(isSignedIn, (signedIn) => {
  if (signedIn && xterm && tabs.value.length === 0) newTab()
})

onBeforeUnmount(() => {
  closeAllTabs()
  observer?.disconnect()
})

const statusLabel = computed(() => {
  const tab = activeTab.value
  if (!tab) return 'Not connected'
  return { connecting: 'Connecting…', ready: 'Connected', closed: 'Closed' }[tab.state]
})
const statusClass = computed(() => `is-${activeTab.value?.state ?? 'idle'}`)
</script>

<template>
  <div class="page">
    <header class="head">
      <NuxtLink :to="`/projects/${id}`" class="back">
        <AppIcon name="arrowLeft" :size="14" />
        {{ project?.name }}
      </NuxtLink>
      <div class="title-row">
        <h1>Shell</h1>
        <span class="state" :class="statusClass"><span class="dot" />{{ statusLabel }}</span>
        <div class="title-actions">
          <button type="button" class="btn deploy" :disabled="!!busy || !isSignedIn || !workspace?.exists" @click="openFolderDialog">
            <AppIcon name="folder" :size="14" />
            Deploy a folder
          </button>
          <button
            v-if="project?.type !== 'shell'"
            type="button"
            class="btn btn-primary deploy"
            :disabled="!!busy || !isSignedIn || (project?.source === 'upload' && !workspace?.exists)"
            @click="startDeploy"
          >
            <AppIcon name="rocket" :size="14" />
            {{ busy === 'apply' || busy === 'redeploy' ? 'Deploying…' : 'Deploy' }}
          </button>
        </div>
      </div>
      <p class="sub">
        A terminal on this project’s workspace, in an isolated container. Install packages, run builds, use git. Tabs share the same container, so a server started in one is visible from the others.
        <template v-if="limits">Closes after {{ limits.idle }} min without typing, or {{ limits.max }} min in total.</template>
      </p>
    </header>

    <p v-if="isLoaded && !isSignedIn" class="notice">Sign in to open a shell.</p>

    <div class="tabs" role="tablist">
      <div v-for="tab in tabs" :key="tab.id" class="tab" :class="{ active: tab.id === activeId }" role="tab" :aria-selected="tab.id === activeId">
        <button type="button" class="tab-label" @click="activate(tab.id)">
          <span class="tab-dot" :class="`is-${tab.state}`" />
          {{ tab.title }}
        </button>
        <button type="button" class="tab-close" :aria-label="`Close ${tab.title}`" @click="removeTab(tab.id)">
          <AppIcon name="x" :size="12" />
        </button>
      </div>
      <button
        type="button"
        class="tab-add"
        title="New tab in the same session"
        :disabled="!isSignedIn || !!busy || tabs.length >= MAX_TABS"
        @click="newTab"
      >
        <AppIcon name="plus" :size="14" />
      </button>
    </div>

    <section class="terminal-wrap">
      <div ref="termsEl" class="terminal" />
      <div v-if="!activeTab || activeTab.state === 'closed'" class="overlay">
        <p v-if="activeTab?.reason">{{ activeTab.reason }}</p>
        <p v-else-if="activeTab">The session ended.</p>
        <button type="button" class="btn btn-primary" :disabled="!!busy || !isSignedIn" @click="reopen">
          <AppIcon name="terminal" :size="14" />
          {{ activeTab ? 'Open a new shell' : 'Open shell' }}
        </button>
      </div>
    </section>

    <section v-if="previewPorts.length" class="share">
      <div class="share-head">
        <div>
          <h2>Public links</h2>
          <p>
            Put a server started in this shell online at a temporary https address. Your server must listen on <code>0.0.0.0</code> (not only localhost)
            on one of: {{ previewPorts.join(', ') }}. A link works while this shell stays open ({{ limits?.max }} min at most) and visitors first see a warning page (unless you turn it off for that link).
          </p>
        </div>
      </div>
      <form class="share-form" @submit.prevent="createLink">
        <div class="share-fields">
          <label class="field-inline">
            <span>Port</span>
            <select v-model="sharePort" aria-label="Port to share">
              <option v-for="port in previewPorts" :key="port" :value="port">{{ port }}</option>
            </select>
          </label>
          <label class="field-inline grow">
            <span>Address</span>
            <span class="name-input">
              <span class="affix">https://</span>
              <input v-model="linkName" type="text" maxlength="40" placeholder="my-demo (or leave empty for a random address)" autocomplete="off" spellcheck="false" aria-label="Link name">
              <span class="affix">.{{ previewDomain }}</span>
            </span>
          </label>
          <label class="field-inline">
            <span>Lasts</span>
            <select v-model="linkTtl" aria-label="Link duration">
              <option value="session">Until the shell closes</option>
              <option v-for="minutes in linkTtls" :key="minutes" :value="minutes">{{ ttlLabel(minutes) }}</option>
            </select>
          </label>
        </div>
        <label v-if="canSkipWarning" class="share-skip" title="Visitors will see your page straight away, without being warned that it is an unreviewed development server">
          <input v-model="skipWarning" type="checkbox">
          <span>No warning page for visitors</span>
        </label>

        <ul class="checks" aria-live="polite">
          <li v-if="checking && !check" class="is-wait">Checking…</li>
          <template v-if="check">
            <li :class="check.nameOk ? 'is-ok' : 'is-bad'">{{ check.nameOk ? (check.name ? `${check.url} is available` : 'A random address will be used') : check.nameError }}</li>
            <li v-if="!check.portOk" class="is-bad">{{ check.portError }}</li>
            <li v-else-if="check.alreadyShared" class="is-bad">Port {{ check.port }} is already shared. Stop its link first.</li>
            <li v-else-if="check.full" class="is-bad">The session already has its maximum number of links. Stop one first.</li>
            <li v-else-if="check.probe.listening" class="is-ok">Your server answers on port {{ check.port }} (HTTP {{ check.probe.status }})</li>
            <li v-else class="is-warn">Nothing answers on port {{ check.port }} yet. Start your server on 0.0.0.0:{{ check.port }}: the link will show an error until then.</li>
          </template>
        </ul>

        <div class="share-confirm">
          <p class="share-summary">
            <strong>{{ finalUrl }}</strong>
            · {{ linkTtl === 'session' ? 'lasts while the shell is open' : `lasts ${ttlLabel(Number(linkTtl))}` }}
            · warning page {{ skipWarning && canSkipWarning ? 'off' : 'on' }}
          </p>
          <button type="submit" class="btn btn-small btn-primary" :disabled="!canCreate || activeTab?.state !== 'ready'">
            <AppIcon name="link" :size="13" />
            {{ check && !check.probe.listening ? 'Create anyway' : 'Create public link' }}
          </button>
        </div>
      </form>
      <p v-if="shareError" class="warn">{{ shareError }}</p>
      <ul v-if="links.length" class="link-list">
        <li v-for="link in links" :key="link.slug">
          <span class="link-port">:{{ link.port }}</span>
          <a :href="link.url" target="_blank" rel="noopener noreferrer" class="link-url">{{ link.url }}</a>
          <span v-if="!link.warning" class="link-flag">no warning</span>
          <span class="link-expiry">{{ expiresIn(link) }}</span>
          <button type="button" class="btn btn-small" @click="copyLink(link)">{{ copiedLink === link.slug ? 'Copied' : 'Copy' }}</button>
          <button type="button" class="btn btn-small" @click="sendControl({ t: 'unshare', slug: link.slug })">Stop</button>
        </li>
      </ul>
    </section>

    <div v-if="folderDialog" class="modal" @click.self="!folderSubmitting && (folderDialog = false)">
      <form class="dialog" @submit.prevent="deployFolder">
        <h2>Deploy a folder as a web service</h2>
        <p class="hint">
          Sends the folder’s files (without node_modules and .git) as a new project, then builds and starts it.
          Your server must listen on the port in the <code>PORT</code> environment variable.
          A folder with a Dockerfile is built with Docker.
        </p>
        <p v-if="folderLoading" class="hint">Looking for applications in the workspace…</p>
        <template v-else-if="folderOptions.length">
          <label class="field">
            <span>Folder</span>
            <select :value="folderForm.path" @change="chooseFolder(($event.target as HTMLSelectElement).value)">
              <option v-for="option in folderOptions" :key="option.path" :value="option.path">{{ option.path === '.' ? '/ (workspace root)' : option.path }} · {{ option.runtime }}</option>
            </select>
          </label>
          <label class="field">
            <span>Project name</span>
            <input v-model="folderForm.name" type="text" autocomplete="off" spellcheck="false" maxlength="40">
          </label>
          <label class="field">
            <span>Runtime</span>
            <select v-model="folderForm.runtime">
              <option value="node">Node.js</option>
              <option value="python">Python</option>
              <option value="docker">Docker (Dockerfile of the folder)</option>
            </select>
          </label>
          <template v-if="folderForm.runtime === 'docker'">
            <div class="field-row">
              <label class="field">
                <span>Container port <em>(optional)</em></span>
                <input v-model="folderForm.containerPort" type="text" inputmode="numeric" autocomplete="off" placeholder="EXPOSE, or 8080">
              </label>
              <label class="field">
                <span>Start command <em>(optional)</em></span>
                <input v-model="folderForm.startCommand" type="text" autocomplete="off" spellcheck="false" placeholder="CMD of the image">
              </label>
            </div>
          </template>
          <label v-else class="field">
            <span>Start command</span>
            <input v-model="folderForm.startCommand" type="text" autocomplete="off" spellcheck="false">
          </label>
          <div v-if="folderForm.runtime !== 'docker'" class="field-row">
            <label class="field">
              <span>Install command</span>
              <input v-model="folderForm.installCommand" type="text" autocomplete="off" spellcheck="false">
            </label>
            <label class="field">
              <span>Build command <em>(optional)</em></span>
              <input v-model="folderForm.buildCommand" type="text" autocomplete="off" spellcheck="false">
            </label>
          </div>
          <label class="check">
            <input v-model="folderForm.copyEnv" type="checkbox">
            <span>Copy this project’s environment variables</span>
          </label>
        </template>
        <p v-if="folderError" class="warn">{{ folderError }}</p>
        <div class="dialog-actions">
          <button type="button" class="btn btn-small" :disabled="folderSubmitting" @click="folderDialog = false">Cancel</button>
          <button type="submit" class="btn btn-small btn-primary" :disabled="folderSubmitting || folderLoading || !folderOptions.length">
            {{ folderSubmitting ? 'Deploying…' : 'Deploy' }}
          </button>
        </div>
      </form>
    </div>

    <p v-if="notice" class="notice">{{ notice }}</p>

    <section ref="workspaceEl" class="workspace">
      <div class="ws-info">
        <h2>Workspace</h2>
        <p>
          <template v-if="workspace?.exists">
            {{ formatSize(workspace.bytes) }} on disk · kept between sessions, with your node_modules and git history.
          </template>
          <template v-else>Created the first time you open the shell.</template>
          <template v-if="project?.type === 'shell'">
            {{ project?.source === 'git' ? ' Cloned from GitHub: commit and push from the shell.' : ' This shell has no deployment: use “Deploy a folder” to put one of its apps online.' }}
          </template>
          <template v-else-if="project?.source === 'git'"> Deployed from Git: commit and push from the shell, then redeploy the project.</template>
          <template v-else-if="workspace?.modified"> Changes not yet applied to the project.</template>
          <template v-else> Changes only go live when you apply them to the project.</template>
        </p>
        <p v-if="workspace?.projectChanged" class="warn">
          The project’s files changed since this workspace was last synced (for example a CLI deploy).
          Pull them into the workspace, or apply to overwrite them.
        </p>
        <div v-if="project?.type !== 'shell'" class="git-access">
          <label class="check">
            <input v-model="projectEnv" type="checkbox" :disabled="!!busy">
            <span>Load the project’s environment variables</span>
          </label>
          <p>
            Makes this project’s variables (often secrets) available in the tabs you open from now on.
            Any program you run there can read them, so turn it on only for code you trust.
          </p>
        </div>
        <div v-if="project?.source === 'git'" class="git-access">
          <label class="check">
            <input v-model="gitPush" type="checkbox" :disabled="!!busy">
            <span>Allow <code>git push</code> in the shell</span>
          </label>
          <p>
            Puts your GitHub token in the shell’s environment for the session only (nothing is saved).
            Any program you run there can read it, so turn it on only for code you trust.
            Applies to the tabs you open from now on.
          </p>
        </div>
      </div>

      <div class="ws-actions">
        <template v-if="confirming === 'apply'">
          <span class="confirm-text">
            Ends the shell (a server running in it stops), replaces the project’s files with the workspace (without node_modules and .git) and deploys it.
            <strong v-if="workspace?.projectChanged">The newer files uploaded to the project will be lost.</strong>
          </span>
          <button type="button" class="btn btn-small" @click="confirming = ''">Cancel</button>
          <button type="button" class="btn btn-small btn-primary" @click="apply">
            {{ workspace?.projectChanged ? 'Overwrite and deploy' : 'Deploy workspace' }}
          </button>
        </template>
        <template v-else-if="confirming === 'redeploy'">
          <span class="confirm-text">
            Deploys the commits already pushed to GitHub ({{ project?.branch }}). Commits and changes that are only in the shell are not included: run git push first.
          </span>
          <button type="button" class="btn btn-small" @click="confirming = ''">Cancel</button>
          <button type="button" class="btn btn-small btn-primary" @click="redeploy">Deploy</button>
        </template>
        <template v-else-if="confirming === 'pull'">
          <span class="confirm-text">
            Ends the shell and makes the workspace identical to the project’s files: your changes there are lost and files that are not in the project are deleted (node_modules and .git are kept).
          </span>
          <button type="button" class="btn btn-small" @click="confirming = ''">Cancel</button>
          <button type="button" class="btn btn-small btn-danger" @click="pull">Pull from project</button>
        </template>
        <template v-else-if="confirming === 'reset'">
          <span class="confirm-text">Deletes the whole workspace and starts again from the project. This cannot be undone.</span>
          <button type="button" class="btn btn-small" @click="confirming = ''">Cancel</button>
          <button type="button" class="btn btn-small btn-danger" @click="reset">Reset workspace</button>
        </template>
        <template v-else>
          <button
            v-if="workspace?.canApply"
            type="button"
            class="btn btn-small"
            :disabled="!!busy || !workspace?.exists"
            @click="confirming = 'apply'"
          >
            <AppIcon name="refresh" :size="13" />
            {{ busy === 'apply' ? 'Applying…' : 'Apply to project' }}
          </button>
          <button
            v-if="workspace?.canApply"
            type="button"
            class="btn btn-small"
            :class="{ 'btn-primary': workspace?.projectChanged }"
            :disabled="!!busy || !workspace?.exists"
            @click="confirming = 'pull'"
          >
            <AppIcon name="folder" :size="13" />
            {{ busy === 'pull' ? 'Pulling…' : 'Pull from project' }}
          </button>
          <button type="button" class="btn btn-small" :disabled="!!busy || !workspace?.exists" @click="confirming = 'reset'">
            <AppIcon name="trash" :size="13" />
            {{ busy === 'reset' ? 'Resetting…' : 'Reset workspace' }}
          </button>
        </template>
      </div>
    </section>
  </div>
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 1280px;
  margin: 0 auto;
  width: 100%;
}

.back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--muted);
}

.back:hover {
  color: var(--text);
}

.title-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 10px;
}

h1 {
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

h2 {
  font-size: 14px;
  font-weight: 600;
}

.sub {
  margin-top: 6px;
  max-width: 720px;
  font-size: 13px;
  line-height: 1.55;
  color: var(--muted);
}

.title-actions {
  display: flex;
  gap: 8px;
  margin-left: auto;
}

.deploy {
  height: 34px;
  padding: 0 14px;
}

.state {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 26px;
  padding: 0 11px;
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  font-size: 12px;
  color: var(--muted);
}

.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--subtle);
}

.state.is-ready {
  color: var(--ok);
  border-color: rgba(34, 199, 138, 0.4);
}

.state.is-ready .dot {
  background: var(--ok);
}

.state.is-connecting {
  color: var(--warn);
  border-color: rgba(245, 158, 11, 0.4);
}

.state.is-connecting .dot {
  background: var(--warn);
}

.terminal-wrap {
  position: relative;
  height: clamp(420px, calc(100vh - 330px), 820px);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  background: #08080a;
  overflow: hidden;
}

.terminal {
  position: absolute;
  inset: 0;
}

.tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: -8px;
  overflow-x: auto;
}

.tab {
  display: inline-flex;
  align-items: center;
  height: 32px;
  border: 1px solid var(--border);
  border-radius: var(--radius) var(--radius) 0 0;
  background: transparent;
  color: var(--muted);
  font-size: 13px;
  white-space: nowrap;
}

.tab.active {
  background: #08080a;
  border-color: var(--border-strong);
  color: var(--text);
}

.tab-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 100%;
  padding: 0 4px 0 12px;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  cursor: pointer;
}

.tab-close,
.tab-add {
  display: inline-grid;
  place-items: center;
  width: 24px;
  height: 24px;
  margin-right: 4px;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--muted);
  cursor: pointer;
}

.tab-close:hover,
.tab-add:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.08);
  color: var(--text);
}

.tab-add {
  width: 30px;
  height: 30px;
  margin: 0 0 0 4px;
}

.tab-add:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.tab-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--subtle);
}

.tab-dot.is-ready {
  background: var(--ok);
}

.tab-dot.is-connecting {
  background: var(--warn);
}

.overlay {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 24px;
  text-align: center;
  font-size: 14px;
  color: var(--soft);
  background: rgba(8, 8, 10, 0.72);
}

.overlay .btn {
  height: 38px;
  padding: 0 16px;
}

.notice {
  padding: 10px 14px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.03);
  font-size: 13px;
  color: var(--soft);
}

.workspace {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 16px 18px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.ws-info p {
  margin-top: 4px;
  max-width: 640px;
  font-size: 13px;
  line-height: 1.55;
  color: var(--muted);
}

.warn {
  color: var(--warn);
}

.share {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.share-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
}

.share-head p {
  margin-top: 4px;
  max-width: 640px;
  font-size: 13px;
  line-height: 1.55;
  color: var(--muted);
}

.share-head code {
  font-family: var(--mono);
  font-size: 12px;
}

.share-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.share-fields {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  flex-wrap: wrap;
}

.field-inline {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
  color: var(--muted);
}

.field-inline.grow {
  flex: 1;
  min-width: 260px;
}

.name-input {
  display: flex;
  align-items: center;
  height: 34px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  background: var(--bg);
  overflow: hidden;
}

.name-input input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0 4px;
  border: 0;
  outline: 0;
  background: none;
  font-family: var(--mono);
  font-size: 13px;
  color: var(--text);
}

.affix {
  padding: 0 8px;
  font-family: var(--mono);
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
}

.checks {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
}

.checks li::before {
  display: inline-block;
  width: 18px;
}

.checks .is-ok {
  color: var(--ok);
}

.checks .is-ok::before {
  content: '✓';
}

.checks .is-bad {
  color: #f87171;
}

.checks .is-bad::before {
  content: '✕';
}

.checks .is-warn {
  color: var(--warn);
}

.checks .is-warn::before {
  content: '!';
}

.checks .is-wait {
  color: var(--muted);
}

.share-confirm {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
}

.share-summary {
  margin: 0;
  font-size: 12.5px;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.share-summary strong {
  font-family: var(--mono);
  font-weight: 500;
  color: var(--text);
}

.link-expiry {
  font-size: 11.5px;
  color: var(--muted);
  white-space: nowrap;
}

.share-skip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--muted);
  white-space: nowrap;
  cursor: pointer;
}

.share-skip input {
  accent-color: var(--primary);
}

.link-flag {
  padding: 2px 8px;
  border: 1px solid rgba(245, 158, 11, 0.4);
  border-radius: 999px;
  font-size: 11px;
  color: var(--warn);
  white-space: nowrap;
}

.share-form select {
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  background: var(--bg);
  font-size: 13px;
  color: var(--text);
}

.share-form .btn,
.link-list .btn {
  height: 34px;
  padding: 0 13px;
  font-size: 13px;
}

.link-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.link-list li {
  display: flex;
  align-items: center;
  gap: 10px;
}

.link-port {
  font-family: var(--mono);
  font-size: 12px;
  color: var(--muted);
}

.link-url {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--mono);
  font-size: 13px;
  color: var(--primary);
}

@media (max-width: 760px) {
  .share-head {
    flex-direction: column;
  }
}

.modal {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.65);
}

.dialog {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(560px, 100%);
  max-height: 100%;
  overflow-y: auto;
  padding: 22px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.hint {
  font-size: 13px;
  line-height: 1.55;
  color: var(--muted);
}

.hint code,
.dialog input {
  font-family: var(--mono);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--soft);
}

.field em {
  font-style: normal;
  color: var(--muted);
}

.field input,
.field select {
  height: 36px;
  padding: 0 11px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  background: var(--paper, #0d0d10);
  font-size: 13px;
  color: var(--text);
}

.field-row {
  display: flex;
  gap: 12px;
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.dialog-actions .btn {
  height: 34px;
  padding: 0 14px;
}

.git-access {
  margin-top: 12px;
}

.check {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}

.check input {
  accent-color: var(--accent);
}

.check code {
  font-family: var(--mono);
  font-size: 12px;
}


.ws-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.ws-actions .btn {
  height: 34px;
  padding: 0 13px;
  font-size: 13px;
}

.confirm-text {
  max-width: 380px;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--soft);
}

.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.btn-danger {
  color: #f87171;
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.4);
}

@media (max-width: 760px) {
  .workspace {
    flex-direction: column;
    align-items: flex-start;
  }

  .ws-actions {
    justify-content: flex-start;
  }
}
</style>
