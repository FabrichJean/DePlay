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

type State = 'idle' | 'connecting' | 'ready' | 'closed'
const state = ref<State>('idle')
const closedReason = ref('')
const notice = ref('')
const limits = ref<{ idle: number, max: number } | null>(null)
const busy = ref<'' | 'apply' | 'pull' | 'reset' | 'redeploy'>('')
const confirming = ref<'' | 'apply' | 'pull' | 'reset' | 'redeploy'>('')
const workspaceEl = ref<HTMLElement | null>(null)

// Projet Git : mettre le jeton GitHub de l'utilisateur dans le shell pour pouvoir pousser (choix retenu par navigateur, désactivé par défaut)
const gitPush = ref(false)
const sessionGitPush = ref(false)
const gitKey = `deplay:shell-git:${id}`
watch(gitPush, (value) => {
  try { localStorage.setItem(gitKey, value ? '1' : '0') } catch { /* stockage indisponible */ }
})

const terminalEl = ref<HTMLElement | null>(null)
let term: import('@xterm/xterm').Terminal | null = null
let fit: import('@xterm/addon-fit').FitAddon | null = null
let socket: WebSocket | null = null
let observer: ResizeObserver | null = null

function errorMessage(error: unknown, fallback: string): string {
  return (error as { data?: { statusMessage?: string } }).data?.statusMessage ?? fallback
}

async function ticket(withGitPush = false) {
  return await $fetch<{ ticket: string, url: string, source: string, gitPush: boolean, gitWarning: string | null }>(`/api/projects/${id}/shell`, {
    method: 'POST',
    body: { gitPush: withGitPush },
  })
}

const CLOSE_REASONS: Record<number, string> = {
  4401: 'The connection ticket was refused or expired. Open the shell again.',
  4404: 'This project is no longer available.',
  4409: 'A shell is already open for your account, probably in another tab.',
  4429: 'The server has too many open shells right now. Try again in a few minutes.',
  4500: 'The shell could not be started.',
}

function disconnect() {
  if (socket) {
    socket.onclose = null
    socket.close()
    socket = null
  }
}

async function connect() {
  if (!term || state.value === 'connecting') return
  disconnect()
  closedReason.value = ''
  notice.value = ''
  state.value = 'connecting'
  term.reset()

  let access: Awaited<ReturnType<typeof ticket>>
  try {
    access = await ticket(project.value?.source === 'git' && gitPush.value)
  } catch (error) {
    state.value = 'closed'
    closedReason.value = errorMessage(error, 'Could not open the shell.')
    return
  }

  sessionGitPush.value = access.gitPush
  if (access.gitWarning) notice.value = access.gitWarning
  const ws = new WebSocket(access.url)
  ws.binaryType = 'arraybuffer'
  socket = ws
  ws.onopen = () => {
    ws.send(JSON.stringify({ t: 'auth', ticket: access.ticket, cols: term?.cols ?? 80, rows: term?.rows ?? 24 }))
  }
  ws.onmessage = (event) => {
    if (typeof event.data !== 'string') {
      term?.write(new Uint8Array(event.data as ArrayBuffer))
      return
    }
    const message = JSON.parse(event.data) as { t: string, text?: string, idleMinutes?: number, maxMinutes?: number }
    if (message.t === 'msg') term?.writeln(`\x1b[2m${message.text}\x1b[0m`)
    else if (message.t === 'ready') {
      state.value = 'ready'
      limits.value = { idle: message.idleMinutes ?? 0, max: message.maxMinutes ?? 0 }
      term?.focus()
      refreshWorkspace()
    }
  }
  ws.onclose = (event) => {
    if (socket !== ws) return
    socket = null
    state.value = 'closed'
    closedReason.value = CLOSE_REASONS[event.code] ?? ''
    refreshWorkspace()
  }
  ws.onerror = () => {
    if (state.value === 'connecting') closedReason.value = 'Could not reach the shell server.'
  }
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
  disconnect()
  state.value = 'idle'
  term?.reset()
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
  disconnect()
  state.value = 'idle'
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
  disconnect()
  state.value = 'idle'
  term?.reset()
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

function formatSize(bytes: number | null): string {
  if (bytes == null) return '—'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  if (bytes < 1024 * 1024 * 1024) return `${Math.round(bytes / (1024 * 1024))} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

onMounted(async () => {
  if (!terminalEl.value) return
  await import('@xterm/xterm/css/xterm.css')
  const [{ Terminal }, { FitAddon }] = await Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit')])
  term = new Terminal({
    fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace",
    fontSize: 14,
    lineHeight: 1.25,
    cursorBlink: true,
    scrollback: 5000,
    theme: { background: '#08080a', foreground: '#e6e6e9', cursor: '#3b82f6', selectionBackground: 'rgba(59,130,246,0.35)' },
  })
  fit = new FitAddon()
  term.loadAddon(fit)
  term.open(terminalEl.value)
  fit.fit()

  term.onData((data) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ t: 'i', d: data }))
  })
  term.onResize(({ cols, rows }) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ t: 'r', c: cols, r: rows }))
  })
  observer = new ResizeObserver(() => fit?.fit())
  observer.observe(terminalEl.value)

  try { gitPush.value = localStorage.getItem(gitKey) === '1' } catch { /* stockage indisponible */ }
  if (isSignedIn.value) await connect()
})

watch(isSignedIn, (signedIn) => {
  if (signedIn && term && state.value === 'idle') connect()
})

onBeforeUnmount(() => {
  disconnect()
  observer?.disconnect()
  term?.dispose()
})

const statusLabel = computed(() => ({ idle: 'Not connected', connecting: 'Connecting…', ready: 'Connected', closed: 'Closed' })[state.value])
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
        <span class="state" :class="`is-${state}`"><span class="dot" />{{ statusLabel }}</span>
        <button
          type="button"
          class="btn btn-primary deploy"
          :disabled="!!busy || !isSignedIn || (project?.source === 'upload' && !workspace?.exists)"
          @click="startDeploy"
        >
          <AppIcon name="rocket" :size="14" />
          {{ busy === 'apply' || busy === 'redeploy' ? 'Deploying…' : 'Deploy' }}
        </button>
      </div>
      <p class="sub">
        A terminal on this project’s workspace, in an isolated container. Install packages, run builds, use git.
        <template v-if="limits">Closes after {{ limits.idle }} min without typing, or {{ limits.max }} min in total.</template>
      </p>
    </header>

    <p v-if="isLoaded && !isSignedIn" class="notice">Sign in to open a shell.</p>

    <section class="terminal-wrap">
      <div ref="terminalEl" class="terminal" />
      <div v-if="state === 'closed' || state === 'idle'" class="overlay">
        <p v-if="closedReason">{{ closedReason }}</p>
        <p v-else-if="state === 'closed'">The session ended.</p>
        <button type="button" class="btn btn-primary" :disabled="!!busy || !isSignedIn" @click="connect">
          <AppIcon name="terminal" :size="14" />
          {{ state === 'closed' ? 'Open a new shell' : 'Open shell' }}
        </button>
      </div>
    </section>

    <p v-if="notice" class="notice">{{ notice }}</p>

    <section ref="workspaceEl" class="workspace">
      <div class="ws-info">
        <h2>Workspace</h2>
        <p>
          <template v-if="workspace?.exists">
            {{ formatSize(workspace.bytes) }} on disk · kept between sessions, with your node_modules and git history.
          </template>
          <template v-else>Created the first time you open the shell.</template>
          <template v-if="project?.source === 'git'"> Deployed from Git: commit and push from the shell, then redeploy the project.</template>
          <template v-else-if="workspace?.modified"> Changes not yet applied to the project.</template>
          <template v-else> Changes only go live when you apply them to the project.</template>
        </p>
        <p v-if="workspace?.projectChanged" class="warn">
          The project’s files changed since this workspace was last synced (for example a CLI deploy).
          Pull them into the workspace, or apply to overwrite them.
        </p>
        <div v-if="project?.source === 'git'" class="git-access">
          <label class="check">
            <input v-model="gitPush" type="checkbox" :disabled="!!busy">
            <span>Allow <code>git push</code> in the shell</span>
          </label>
          <p>
            Puts your GitHub token in the shell’s environment for the session only (nothing is saved).
            Any program you run there can read it, so turn it on only for code you trust.
            <button
              v-if="state === 'ready' && gitPush !== sessionGitPush"
              type="button"
              class="link"
              @click="connect"
            >
              Reconnect to apply
            </button>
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

.deploy {
  margin-left: auto;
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
  padding: 12px 0 8px 14px;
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

.link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--accent);
  cursor: pointer;
  text-decoration: underline;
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
