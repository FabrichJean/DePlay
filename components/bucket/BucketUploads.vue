<script setup lang="ts">
// File d'envoi des fichiers : 3 envois à la fois, progression par fichier, annulation, reprise, et choix en cas de nom déjà pris
interface Upload {
  id: number
  file: File
  /** Chemin de destination dans le bucket, sans « / » au début */
  path: string
  status: 'queued' | 'uploading' | 'done' | 'error' | 'conflict' | 'skipped' | 'cancelled'
  loaded: number
  error: string
  xhr: XMLHttpRequest | null
}

const props = defineProps<{ bucketId: string, maxFileBytes: number }>()
const emit = defineEmits<{ uploaded: [], idle: [] }>()

const { getToken } = useAuth()
const items = ref<Upload[]>([])
const collapsed = ref(false)
const CONCURRENCY = 3
let counter = 0

const active = computed(() => items.value.filter((item) => ['queued', 'uploading'].includes(item.status)))
const conflicts = computed(() => items.value.filter((item) => item.status === 'conflict'))
const failed = computed(() => items.value.filter((item) => item.status === 'error'))
const doneCount = computed(() => items.value.filter((item) => item.status === 'done').length)
const totalBytes = computed(() => active.value.reduce((sum, item) => sum + item.file.size, 0))
const loadedBytes = computed(() => active.value.reduce((sum, item) => sum + item.loaded, 0))
const percent = computed(() => (totalBytes.value ? Math.round((loadedBytes.value / totalBytes.value) * 100) : 0))
const visible = computed(() => items.value.length > 0)

// Valide un nom de fichier avant d'envoyer quoi que ce soit
function invalidReason(file: File, path: string): string {
  if (file.size > props.maxFileBytes) return `Too large (${formatSize(props.maxFileBytes)} at most)`
  const segments = path.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..' || /[\\\u0000-\u001f\u007f]/.test(segment))) return 'Invalid name'
  if (segments.some((segment) => new TextEncoder().encode(segment).length > 255)) return 'Name too long'
  return ''
}

function add(files: { file: File, path: string }[]) {
  for (const { file, path } of files) {
    const reason = invalidReason(file, path)
    items.value.push({ id: ++counter, file, path, status: reason ? 'error' : 'queued', loaded: 0, error: reason, xhr: null })
  }
  collapsed.value = false
  pump()
}

function send(item: Upload, overwrite: boolean): Promise<void> {
  return new Promise((resolveSend) => {
    void (async () => {
      const token = await unref(getToken)().catch(() => null)
      const xhr = new XMLHttpRequest()
      item.xhr = xhr
      item.status = 'uploading'
      item.loaded = 0
      xhr.open('PUT', `/api/buckets/${props.bucketId}/file?path=${encodeURIComponent(`/${item.path}`)}${overwrite ? '&overwrite=1' : ''}`)
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
      xhr.upload.onprogress = (event) => { item.loaded = event.loaded }
      xhr.onload = () => {
        let json: { statusMessage?: string, data?: { code?: string } } | null = null
        try { json = xhr.responseText ? JSON.parse(xhr.responseText) : null } catch { json = null }
        if (xhr.status >= 200 && xhr.status < 300) {
          item.status = 'done'
          item.loaded = item.file.size
          emit('uploaded')
        } else if (xhr.status === 409 && json?.data?.code === 'exists') {
          item.status = 'conflict'
        } else {
          item.status = 'error'
          item.error = json?.statusMessage ?? `Failed (${xhr.status})`
        }
        item.xhr = null
        resolveSend()
      }
      xhr.onerror = () => { item.status = 'error'; item.error = 'Network error'; item.xhr = null; resolveSend() }
      xhr.onabort = () => { item.status = 'cancelled'; item.xhr = null; resolveSend() }
      xhr.send(item.file)
    })()
  })
}

let running = 0
function pump() {
  while (running < CONCURRENCY) {
    const next = items.value.find((item) => item.status === 'queued')
    if (!next) break
    // Marqué tout de suite : sinon la boucle reprendrait le même fichier avant que l'envoi (asynchrone) ne démarre
    next.status = 'uploading'
    running++
    void send(next, false).finally(() => {
      running--
      pump()
      if (running === 0 && !items.value.some((item) => item.status === 'queued')) emit('idle')
    })
  }
}

function cancel(item: Upload) {
  if (item.xhr) item.xhr.abort()
  else if (item.status === 'queued') item.status = 'cancelled'
}

function cancelAll() {
  for (const item of active.value) cancel(item)
}

function retry(item: Upload) {
  item.status = 'queued'
  item.error = ''
  item.loaded = 0
  pump()
}

// Nom déjà pris : remplacer, garder les deux (« nom (1).ext »), ou ignorer
async function resolveConflicts(choice: 'replace' | 'keep-both' | 'skip') {
  const pending = [...conflicts.value]
  if (choice === 'skip') { for (const item of pending) item.status = 'skipped'; return }
  for (const item of pending) {
    if (choice === 'replace') {
      running++
      void send(item, true).finally(() => { running--; pump() })
      continue
    }
    const dot = item.path.lastIndexOf('.')
    const slash = item.path.lastIndexOf('/')
    const hasExtension = dot > slash + 1
    const stem = hasExtension ? item.path.slice(0, dot) : item.path
    const extension = hasExtension ? item.path.slice(dot) : ''
    running++
    void (async () => {
      for (let n = 1; n <= 50; n++) {
        item.path = `${stem} (${n})${extension}`
        await send(item, false)
        if (item.status !== 'conflict') break
      }
      if (item.status === 'conflict') { item.status = 'error'; item.error = 'Could not find a free name' }
    })().finally(() => { running--; pump() })
  }
}

function clearFinished() {
  items.value = items.value.filter((item) => ['queued', 'uploading', 'conflict'].includes(item.status))
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (active.value.length) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
  cancelAll()
})

defineExpose({ add, active })
</script>

<template>
  <aside v-if="visible" class="uploads" aria-live="polite">
    <header @click="collapsed = !collapsed">
      <div class="title">
        <AppIcon name="upload" :size="15" />
        <span v-if="active.length">Uploading {{ active.length }} file{{ active.length > 1 ? 's' : '' }} · {{ percent }}%</span>
        <span v-else-if="conflicts.length">{{ conflicts.length }} file{{ conflicts.length > 1 ? 's' : '' }} already exist{{ conflicts.length > 1 ? '' : 's' }}</span>
        <span v-else>{{ doneCount }} uploaded{{ failed.length ? ` · ${failed.length} failed` : '' }}</span>
      </div>
      <div class="head-actions" @click.stop>
        <button v-if="active.length" type="button" class="link" @click="cancelAll">Cancel all</button>
        <button v-else-if="!conflicts.length" type="button" class="link" @click="clearFinished">Clear</button>
        <button type="button" class="icon" :aria-label="collapsed ? 'Expand' : 'Collapse'" @click="collapsed = !collapsed">
          <AppIcon name="chevronDown" :size="15" :style="{ transform: collapsed ? 'rotate(180deg)' : 'none' }" />
        </button>
      </div>
    </header>
    <div v-if="active.length" class="overall"><span :style="{ width: `${percent}%` }" /></div>

    <div v-if="conflicts.length && !collapsed" class="conflicts">
      <p>{{ conflicts.length }} file{{ conflicts.length > 1 ? 's' : '' }} with the same name already exist{{ conflicts.length > 1 ? '' : 's' }} here.</p>
      <div class="choices">
        <button type="button" class="btn btn-small" @click="resolveConflicts('replace')">Replace</button>
        <button type="button" class="btn btn-small" @click="resolveConflicts('keep-both')">Keep both</button>
        <button type="button" class="btn btn-small" @click="resolveConflicts('skip')">Skip</button>
      </div>
    </div>

    <ul v-if="!collapsed">
      <li v-for="item in items" :key="item.id" :class="`is-${item.status}`">
        <div class="line">
          <span class="name" :title="item.path">{{ item.path }}</span>
          <span class="state">
            <template v-if="item.status === 'uploading'">{{ Math.round((item.loaded / Math.max(1, item.file.size)) * 100) }}%</template>
            <template v-else-if="item.status === 'queued'">waiting</template>
            <template v-else-if="item.status === 'done'">done</template>
            <template v-else-if="item.status === 'conflict'">exists</template>
            <template v-else-if="item.status === 'skipped'">skipped</template>
            <template v-else-if="item.status === 'cancelled'">cancelled</template>
            <template v-else>{{ item.error }}</template>
          </span>
          <button v-if="['uploading', 'queued'].includes(item.status)" type="button" class="icon" aria-label="Cancel" @click="cancel(item)"><AppIcon name="x" :size="13" /></button>
          <button v-else-if="['error', 'cancelled'].includes(item.status) && !item.error.startsWith('Too large') && item.error !== 'Invalid name'" type="button" class="icon" aria-label="Retry" @click="retry(item)"><AppIcon name="refresh" :size="13" /></button>
        </div>
        <div v-if="item.status === 'uploading'" class="bar"><span :style="{ width: `${(item.loaded / Math.max(1, item.file.size)) * 100}%` }" /></div>
      </li>
    </ul>
  </aside>
</template>

<style scoped>
.uploads {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 150;
  width: min(380px, calc(100vw - 40px));
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
  overflow: hidden;
}

header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 11px 12px 11px 14px;
  cursor: pointer;
}

.title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
}

.head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.link {
  padding: 2px 6px;
  font-size: 12px;
  color: var(--primary);
}

.icon {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  color: var(--muted);
}

.icon:hover {
  background: var(--card-hover);
  color: var(--text);
}

.overall {
  height: 2px;
  background: var(--border);
}

.overall span,
.bar span {
  display: block;
  height: 100%;
  background: var(--primary);
  transition: width 0.15s;
}

.conflicts {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 14px;
  border-top: 1px solid var(--border);
  font-size: 12.5px;
  color: var(--warn);
}

.choices {
  display: flex;
  gap: 6px;
}

ul {
  max-height: 260px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
  border-top: 1px solid var(--border);
}

li {
  padding: 7px 14px;
  font-size: 12.5px;
}

li + li {
  border-top: 1px solid var(--border);
}

.line {
  display: flex;
  align-items: center;
  gap: 8px;
}

.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.state {
  flex-shrink: 0;
  max-width: 45%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--muted);
}

.is-done .state {
  color: var(--ok);
}

.is-error .state {
  color: var(--danger);
}

.is-conflict .state {
  color: var(--warn);
}

.bar {
  height: 3px;
  margin-top: 5px;
  border-radius: 2px;
  background: var(--border);
  overflow: hidden;
}
</style>
