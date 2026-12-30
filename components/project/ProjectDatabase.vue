<script setup lang="ts">
import type { Project } from '~/types/project'

// Base MySQL d'un web service : création, état, sauvegardes, mot de passe, suppression. Les mots de passe ne sont jamais affichés.
interface Backup { name: string, kind: 'daily' | 'manual' | 'prerestore' | 'final', createdAt: string, bytes: number }
interface DatabaseState {
  status: 'creating' | 'running' | 'stopped' | 'error' | 'deleting'
  error: string
  pending: string
  sizeBytes: number
  overLimit: boolean
  ready: boolean
  lastBackupAt: string | null
}

const props = defineProps<{ project: Project }>()
const base = `/api/projects/${props.project.id}/database`

const { data, error: loadError, refresh } = await useFetch<{ database: DatabaseState | null, backups: Backup[], maxBytes: number, envNames: string[], overridden: string[] }>(base, { key: `database:${props.project.id}` })

const STATUS = {
  creating: { label: 'Creating…', dot: 'run' },
  running: { label: 'Running', dot: 'ok' },
  stopped: { label: 'Stopped', dot: 'warn' },
  error: { label: 'Error', dot: 'bad' },
  deleting: { label: 'Deleting…', dot: 'warn' },
} as const
const KINDS = { daily: 'Daily', manual: 'Manual', prerestore: 'Before a restore', final: 'Final' } as const
const PENDING: Record<string, string> = { backup: 'Backing up…', rotate: 'Changing the password…', restore: 'Restoring…' }

const database = computed(() => data.value?.database ?? null)
const percent = computed(() => Math.min(100, Math.round(((database.value?.sizeBytes ?? 0) / (data.value?.maxBytes || 1)) * 100)))
const idle = computed(() => database.value?.status === 'running' && !database.value.pending)

const busy = ref(false)
const failure = ref('')
const notice = ref('')
const dialog = ref<'' | 'rotate' | 'delete' | 'restore'>('')
const chosen = ref<Backup | null>(null)

async function send(request: () => Promise<unknown>, done = '') {
  busy.value = true
  failure.value = ''
  notice.value = ''
  try {
    await request()
    notice.value = done
  } catch (error) {
    failure.value = (error as { data?: { statusMessage?: string } }).data?.statusMessage || 'Something went wrong. Please try again.'
  } finally {
    busy.value = false
    dialog.value = ''
    await refresh()
  }
}

const create = () => send(() => $fetch(base, { method: 'POST' }))
const backup = () => send(() => $fetch(`${base}/action`, { method: 'POST', body: { action: 'backup' } }), 'The backup appears in the list when it is ready.')

function confirmDialog({ confirm }: { confirm: string }) {
  if (dialog.value === 'rotate') return send(() => $fetch(`${base}/action`, { method: 'POST', body: { action: 'rotate' } }))
  if (dialog.value === 'restore') return send(() => $fetch(`${base}/action`, { method: 'POST', body: { action: 'restore', backup: chosen.value?.name, confirm } }))
  if (dialog.value === 'delete') return send(() => $fetch(base, { method: 'DELETE', body: { confirm } }))
}

function askRestore(item: Backup) {
  chosen.value = item
  dialog.value = 'restore'
}

// L'état change côté worker : relu souvent pendant une opération, rarement sinon
let timer: ReturnType<typeof setTimeout> | undefined
function poll() {
  const moving = database.value && (database.value.pending || database.value.status === 'creating' || database.value.status === 'deleting')
  timer = setTimeout(async () => {
    if (database.value && !document.hidden) await refresh()
    poll()
  }, moving ? 3000 : 20_000)
}
onMounted(poll)
onBeforeUnmount(() => clearTimeout(timer))
watch(() => database.value?.status, () => { clearTimeout(timer); if (import.meta.client) poll() })
</script>

<template>
  <div class="pp-body">
    <div class="pp-head">
      <div>
        <h3>{{ $t('MySQL database') }}</h3>
        <p class="pp-muted">{{ $t('A private MySQL 8.4 server for this service only. It is not reachable from the Internet or from other projects.') }}</p>
      </div>
      <button v-if="data && !database" type="button" class="btn btn-primary btn-small" :disabled="busy" @click="create"><AppIcon name="plus" :size="13" /> {{ $t(busy ? 'Creating…' : 'Create a database') }}</button>
    </div>

    <p v-if="loadError" class="pp-note bad" role="alert">{{ $t('The database could not be loaded.') }}</p>
    <p v-if="failure" class="pp-note bad" role="alert">{{ $t(failure) }}</p>
    <p v-if="notice" class="pp-note accent" role="status">{{ $t(notice) }}</p>

    <template v-if="database">
      <p v-if="database.error" class="pp-note bad" role="alert">{{ database.error }}</p>
      <p v-if="database.overLimit" class="pp-note warn">{{ $t('The database is over its size limit: it only accepts reads and deletions until you free some space.') }}</p>

      <div class="pp-row">
        <span class="pp-dot" :class="STATUS[database.status].dot" />
        <div class="pp-grow">
          <p class="pp-title">{{ $t(STATUS[database.status].label) }} <span v-if="database.pending" class="pp-chip accent">{{ $t(PENDING[database.pending] ?? 'Working…') }}</span></p>
          <p v-if="database.ready" class="pp-sub">{{ formatSize(database.sizeBytes) }} / {{ formatSize(data!.maxBytes) }} ({{ percent }}%)</p>
          <p v-else-if="database.status === 'creating'" class="pp-sub">{{ $t('This takes about a minute. The service restarts by itself when the database is ready.') }}</p>
        </div>
      </div>

      <div class="pp-actions">
        <button v-if="database.status === 'error' && !database.ready" type="button" class="btn btn-small" :disabled="busy" @click="create">{{ $t('Try again') }}</button>
        <template v-if="database.ready">
          <button type="button" class="btn btn-small" :disabled="busy || !idle" @click="backup"><AppIcon name="archive" :size="12" /> {{ $t('Back up now') }}</button>
          <button type="button" class="btn btn-small" :disabled="busy || !idle" @click="dialog = 'rotate'"><AppIcon name="key" :size="12" /> {{ $t('Change the password') }}</button>
        </template>
        <button v-if="database.status !== 'deleting'" type="button" class="btn btn-small btn-danger" :disabled="busy" @click="dialog = 'delete'">{{ $t('Delete') }}</button>
      </div>
    </template>

    <div v-if="data">
      <p class="pp-title">{{ $t('Connection') }}</p>
      <p class="pp-muted">{{ $t('Your service receives these variables when it starts, so there is nothing to copy. The password is never shown.') }}</p>
      <p class="names"><span v-for="name in data.envNames" :key="name" class="pp-chip mono">{{ name }}</span></p>
      <p v-if="data.overridden.length" class="pp-note warn">{{ $t('These variables are also set in the project. The values of the database replace them: {0}', [data.overridden.join(', ')]) }}</p>
    </div>

    <div v-if="database?.ready">
      <p class="pp-title">{{ $t('Backups') }}</p>
      <p class="pp-muted">{{ $t('One backup a day, the last 7 are kept, plus your last 3 manual ones.') }}</p>
      <ul v-if="data?.backups.length" class="pp-list">
        <li v-for="item in data.backups" :key="item.name" class="pp-row">
          <div class="pp-grow">
            <p class="pp-title">{{ adminDate(item.createdAt) }}</p>
            <p class="pp-sub">{{ $t(KINDS[item.kind]) }} · {{ formatSize(item.bytes) }}</p>
          </div>
          <a class="btn btn-small" :href="`${base}/backups/${item.name}`" download><AppIcon name="download" :size="12" /> {{ $t('Download') }}</a>
          <button type="button" class="btn btn-small" :disabled="busy || !idle" @click="askRestore(item)">{{ $t('Restore') }}</button>
        </li>
      </ul>
      <p v-else class="pp-muted">{{ $t('No backup yet.') }}</p>
    </div>

    <ConfirmDialog
      :open="dialog === 'rotate'"
      :title="$t('Change the password?')"
      :message="$t('A new password is generated and the service restarts to use it.')"
      :confirm-label="$t('Change the password')"
      :busy="busy"
      @confirm="confirmDialog"
      @cancel="dialog = ''"
    />
    <ConfirmDialog
      :open="dialog === 'restore'"
      :title="$t('Restore this backup?')"
      :message="$t('The current data is replaced by the backup of {0}. It is backed up first, and the service restarts.', [adminDate(chosen?.createdAt)])"
      :confirm-label="$t('Restore')"
      :confirm-word="project.name"
      danger
      :busy="busy"
      @confirm="confirmDialog"
      @cancel="dialog = ''"
    />
    <ConfirmDialog
      :open="dialog === 'delete'"
      :title="$t('Delete this database?')"
      :message="$t('All its data is deleted and you can no longer download its backups. The service restarts without a database.')"
      :confirm-label="$t('Delete')"
      :confirm-word="project.name"
      danger
      :busy="busy"
      @confirm="confirmDialog"
      @cancel="dialog = ''"
    />
  </div>
</template>

<style scoped>
.names {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 10px 0;
}
</style>
