<script setup lang="ts">
import { PRESETS } from '~/constants/presets'
import type { ProjectSource, RepositoryOption, WebsiteProjectInput } from '~/types/website'

const props = defineProps<{
  form: WebsiteProjectInput
  error?: string
}>()

const files = defineModel<File[]>('files', { default: () => [] })

// Lie le compte GitHub à Clerk (y compris pour un compte connecté par email) avec le droit d'accès aux dépôts
const { user } = useUser()
const clerk = useClerk()
const connecting = ref(false)
const connectError = ref('')

// Codes Clerk quand l'adresse email du compte GitHub appartient déjà à un autre compte Deplay
const CLAIMED_CODES = ['oauth_identification_claimed', 'external_account_exists', 'identification_claimed']
const CLAIMED_MESSAGE = 'This GitHub account uses an email address that already belongs to another Deplay account. Sign in with that account, or use a GitHub account with a different email.'

function clerkMessage(cause: unknown): string {
  const code = (cause as { errors?: { code?: string }[] }).errors?.[0]?.code
  if (code && CLAIMED_CODES.includes(code)) return CLAIMED_MESSAGE
  const first = (cause as { errors?: { longMessage?: string, message?: string }[] }).errors?.[0]
  return first?.longMessage || first?.message || (cause as Error).message || 'Could not connect GitHub.'
}

// Clerk exige une vérification récente du compte (mot de passe, code) avant de lier un compte externe
function needsVerification(cause: unknown): boolean {
  const first = (cause as { errors?: { code?: string, message?: string }[] }).errors?.[0]
  return first?.code?.includes('reverification') || first?.message?.includes('additional verification') || false
}

const { connection, connectUrl } = useGithubConnection()
const route = useRoute()
// Retour de la connexion GitHub de Deplay (?github=connected|denied|failed)
onMounted(() => {
  if (route.query.github === 'denied') connectError.value = 'GitHub access was not granted.'
  else if (route.query.github === 'failed') connectError.value = 'Could not connect GitHub. Please try again.'
})

async function connectGithub() {
  connectError.value = ''
  connecting.value = true
  // Connexion propre à Deplay : le même compte GitHub peut servir à plusieurs comptes
  if (connection.value.enabled) {
    window.location.href = connectUrl('import')
    return
  }
  try {
    // Clerk renvoie l'adresse d'autorisation GitHub : c'est à nous de rediriger vers elle, puis GitHub revient sur /sso-callback
    const account = await user.value?.createExternalAccount({
      strategy: 'oauth_github',
      redirectUrl: `${window.location.origin}/sso-callback`,
      additionalScopes: ['repo'],
    })
    const authorizeUrl = account?.verification?.externalVerificationRedirectURL?.toString()
    $fetch('/api/activity/client', { method: 'POST', body: { action: 'github.connect.started' } }).catch(() => {})
    if (!authorizeUrl) throw new Error('GitHub did not return an authorization link. Please try again.')
    window.location.href = authorizeUrl
  } catch (cause) {
    if (needsVerification(cause)) {
      // Vérification puis nouvelle tentative automatique ; annulation = on revient au bouton
      clerk.value.__internal_openReverification({
        afterVerification: () => connectGithub(),
        afterVerificationCancelled: () => {
          connecting.value = false
        },
      })
      return
    }
    console.error('Connect GitHub failed:', cause)
    $fetch('/api/activity/client', { method: 'POST', body: { action: 'github.connect.failed', code: (cause as { errors?: { code?: string }[] }).errors?.[0]?.code ?? 'exception', message: (cause as Error).message } }).catch(() => {})
    connectError.value = clerkMessage(cause)
    connecting.value = false
  }
}

const query = ref('')
const dragging = ref(false)
const skipped = ref(0)

const SOURCES: { value: ProjectSource; label: string; description: string }[] = [
  { value: 'git', label: 'Git repository', description: 'Build from a connected repository' },
  { value: 'upload', label: 'Upload files', description: 'Drop a folder or files, no Git needed' },
]

// Dépôts réels du compte GitHub connecté à Clerk
const { data: github, status: githubStatus } = useFetch<{ connected: boolean, privateAccess: boolean, repositories: RepositoryOption[] }>(
  '/api/github/repositories',
  { key: 'github-repositories', lazy: true, default: () => ({ connected: false, privateAccess: false, repositories: [] }) },
)

const allRepositories = computed(() => github.value?.repositories ?? [])
const loadingRepositories = computed(() => githubStatus.value === 'pending')

const visibleRepositories = computed(() => {
  const q = query.value.trim().toLowerCase()
  return q ? allRepositories.value.filter((repo) => repo.fullName.toLowerCase().includes(q)) : allRepositories.value
})

const totalSize = computed(() => files.value.reduce((sum, file) => sum + file.size, 0))

const presetLabel = (value: string) => PRESETS.find((preset) => preset.value === value)?.label ?? value

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

// Nom suggéré : dossier racine du dépôt ou du dossier déposé, sinon nom du fichier
function suggestName(source: string) {
  if (props.form.name) return
  const base = source.split('/')[0].replace(/\.[a-z0-9]+$/i, '')
  props.form.name = base.toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 40)
}

// Choisir un dépôt pré-remplit la branche, le framework détecté et un nom de projet
function select(repo: RepositoryOption) {
  props.form.source = 'git'
  props.form.repository = repo.fullName
  props.form.branch = repo.defaultBranch
  props.form.preset = repo.detectedPreset
  suggestName(repo.fullName.split('/')[1] ?? '')
}

function setSource(source: ProjectSource) {
  props.form.source = source
}

// Dépendances, historiques et caches : inutiles pour le build, et souvent trop lourds
const IGNORED_SEGMENTS = new Set(['node_modules', '.git', '.nuxt', '.output', '.cache', 'coverage', '.DS_Store'])

function isIgnored(file: File): boolean {
  return (file.webkitRelativePath || file.name).split('/').some((part) => IGNORED_SEGMENTS.has(part))
}

function addFiles(list: FileList | File[] | null | undefined) {
  if (!list || !list.length) return
  const all = Array.from(list)
  const incoming = all.filter((file) => !isIgnored(file))
  skipped.value += all.length - incoming.length
  if (!incoming.length) return

  files.value = [...files.value, ...incoming]
  props.form.source = 'upload'
  suggestName(incoming[0].webkitRelativePath || incoming[0].name)
}

function onDrop(event: DragEvent) {
  dragging.value = false
  addFiles(event.dataTransfer?.files)
}

function onPick(event: Event) {
  const input = event.target as HTMLInputElement
  addFiles(input.files)
  input.value = ''
}

function clearFiles() {
  files.value = []
}
</script>

<template>
  <div class="step-body">
    <div class="segmented" role="tablist" :aria-label="$t('Source')">
      <button
        v-for="source in SOURCES"
        :key="source.value"
        type="button"
        role="tab"
        class="seg"
        :class="{ 'is-active': form.source === source.value }"
        :aria-selected="form.source === source.value"
        @click="setSource(source.value)"
      >
        {{ $t(source.label) }}
      </button>
    </div>

    <!-- Mode Git -->
    <template v-if="form.source === 'git'">
      <label class="search">
        <AppIcon name="search" :size="16" />
        <input v-model="query" type="search" :placeholder="$t('Search repositories...')" />
      </label>

      <div v-if="github?.connected && !github?.privateAccess && !loadingRepositories" class="connect hint-block">
        <p class="muted hint">
          {{ $t('Private repositories are missing: reconnect GitHub and allow the repository (repo) permission.') }}
        </p>
        <button type="button" class="btn" :disabled="connecting" @click="connectGithub">
          <AppIcon name="github" :size="14" />
          {{ $t(connecting ? 'Redirecting to GitHub…' : 'Reconnect GitHub') }}
        </button>
      </div>
      <p v-if="loadingRepositories" class="muted empty">{{ $t('Loading your repositories…') }}</p>
      <div v-else-if="!github?.connected" class="connect">
        <p class="muted empty">{{ $t('Connect your GitHub account to import your repositories.') }}</p>
        <button type="button" class="btn btn-primary" :disabled="connecting" @click="connectGithub">
          <AppIcon name="github" :size="14" />
          {{ $t(connecting ? 'Redirecting to GitHub…' : 'Connect GitHub') }}
        </button>
        <p v-if="connectError" class="banner">{{ $t(connectError) }}</p>
      </div>

      <ul v-else class="repos" role="listbox" :aria-label="$t('Repositories')">
        <li v-for="repo in visibleRepositories" :key="repo.fullName">
          <button
            type="button"
            class="repo"
            role="option"
            :aria-selected="form.repository === repo.fullName"
            :class="{ 'is-selected': form.repository === repo.fullName }"
            @click="select(repo)"
          >
            <span class="repo-main">
              <AppIcon name="github" :size="16" />
              <span class="repo-name">{{ repo.fullName }}</span>
              <AppIcon v-if="repo.private" name="lock" :size="13" class="repo-lock" :aria-label="$t('Private repository')" />
            </span>
            <span class="repo-meta">
              <span class="tag">{{ presetLabel(repo.detectedPreset) }}</span>
              <span class="muted">{{ repo.updatedLabel }}</span>
            </span>
          </button>
        </li>
        <li v-if="!visibleRepositories.length" class="muted empty">{{ $t('No repository matches "{0}".', [query]) }}</li>
      </ul>

      <label class="field">
        <span class="label">{{ $t('Branch') }}</span>
        <input v-model="form.branch" type="text" :placeholder="$t('main')" />
      </label>
    </template>

    <!-- Mode upload -->
    <template v-else>
      <label
        class="dropzone"
        :class="{ 'is-dragging': dragging }"
        @dragover.prevent="dragging = true"
        @dragleave.prevent="dragging = false"
        @drop.prevent="onDrop"
      >
        <span class="drop-icon"><AppIcon name="box" :size="20" /></span>
        <span class="drop-title">{{ $t('Drop your project here') }}</span>
        <span class="muted">{{ $t('or pick files below') }}</span>
        <span class="picks">
          <span class="pick">
            {{ $t('Choose files') }}
            <input type="file" multiple class="sr-only" @change="onPick" />
          </span>
          <span class="pick">
            {{ $t('Choose folder') }}
            <input type="file" multiple webkitdirectory class="sr-only" @change="onPick" />
          </span>
        </span>
      </label>

      <div v-if="files.length" class="summary-bar">
        <span>
          <strong>{{ files.length }}</strong> file{{ files.length > 1 ? 's' : '' }}
          · {{ formatSize(totalSize) }}
        </span>
        <button type="button" class="clear" @click="clearFiles">{{ $t('Clear') }}</button>
      </div>
    </template>

    <p v-if="skipped" class="muted">{{ skipped }} file{{ skipped > 1 ? 's' : '' }} skipped (node_modules, .git, build caches).</p>
    <p v-if="error" class="error">{{ error }}</p>
  </div>
</template>

<style scoped>
.step-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.muted {
  color: var(--muted);
  font-size: 12px;
}

.error {
  font-size: 12px;
  color: var(--danger);
}

.segmented {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg);
}

.seg {
  height: 34px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  color: var(--muted);
  transition: background 0.15s, color 0.15s;
}

.seg.is-active {
  background: var(--card-hover);
  color: var(--text);
}

.search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg);
  color: var(--muted);
}

.search:focus-within {
  border-color: var(--primary-border);
}

.search input {
  flex: 1;
  min-width: 0;
  background: none;
  border: 0;
  outline: 0;
  color: var(--text);
  font: inherit;
  font-size: 13px;
}

.repos {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 260px;
  overflow-y: auto;
}

.repo {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--bg);
  text-align: left;
  transition: border-color 0.15s, background 0.15s;
}

.repo:hover {
  background: var(--card-hover);
}

.repo.is-selected {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.repo-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-weight: 600;
  font-size: 13px;
}

.repo-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.repo-lock {
  flex-shrink: 0;
  color: var(--muted);
}

.repo-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.tag {
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid var(--border);
  color: var(--muted);
  font-size: 11px;
}

.empty {
  padding: 12px 0;
  text-align: center;
}

.hint {
  font-size: 12px;
  line-height: 1.5;
  margin-bottom: 8px;
}

.connect {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 8px 0 14px;
}

.hint-block {
  align-items: flex-start;
  padding-top: 0;
}

.banner {
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: rgba(248, 113, 113, 0.1);
  color: var(--danger);
  font-size: 13px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 260px;
}

.label {
  font-size: 12px;
  font-weight: 500;
  color: var(--muted);
}

.field input {
  height: 36px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  outline: 0;
}

.field input:focus {
  border-color: var(--primary-border);
}

.dropzone {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 26px 16px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  text-align: center;
  cursor: default;
  transition: border-color 0.15s, background 0.15s;
}

.dropzone.is-dragging {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.drop-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: var(--radius-sm);
  background: var(--primary-soft);
  color: var(--primary);
  margin-bottom: 4px;
}

.drop-title {
  font-weight: 600;
  font-size: 14px;
}

.picks {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}

.pick {
  position: relative;
  display: inline-flex;
  align-items: center;
  height: 32px;
  padding: 0 12px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--card);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}

.pick:hover {
  background: var(--card-hover);
}

.sr-only {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}

.summary-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-radius: var(--radius-sm);
  background: var(--bg);
  border: 1px solid var(--border);
  font-size: 13px;
}

.clear {
  font-size: 12px;
  color: var(--muted);
}

.clear:hover {
  color: var(--danger);
}
</style>
