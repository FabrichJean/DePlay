<script setup lang="ts">
import type { BucketEntry } from '~/utils/bucket-client'
// Choix d'un dossier de destination pour déplacer ou copier : on navigue dans l'arborescence, on peut créer un dossier
const props = defineProps<{ bucketId: string, mode: 'move' | 'copy', count: number, exclude: string[], startPath: string }>()
const emit = defineEmits<{ close: [], choose: [path: string] }>()
const { getToken } = useAuth()

const path = ref(props.startPath)
const folders = ref<string[]>([])
const loading = ref(false)
const error = ref('')
const creating = ref(false)
const newName = ref('')

async function api<T>(url: string, options: Record<string, unknown> = {}): Promise<T> {
  const token = await unref(getToken)().catch(() => null)
  return await $fetch<T>(url, { ...options, headers: token ? { Authorization: `Bearer ${token}` } : {} })
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const result = await api<{ entries: BucketEntry[] }>(`/api/buckets/${props.bucketId}/list`, { query: { path: path.value } })
    folders.value = result.entries.filter((entry) => entry.type === 'folder').map((entry) => entry.name).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Could not read this folder.')
    folders.value = []
  } finally {
    loading.value = false
  }
}
onMounted(load)

const crumbs = computed(() => {
  const parts = path.value ? path.value.split('/') : []
  return parts.map((name, index) => ({ name, path: parts.slice(0, index + 1).join('/') }))
})

// Un dossier ne peut pas être déplacé ou copié dans lui-même ni dans l'un de ses sous-dossiers
const blocked = (candidate: string) => props.exclude.some((excluded) => candidate === excluded || candidate.startsWith(`${excluded}/`))
const sameFolder = computed(() => props.mode === 'move' && props.exclude.length > 0 && props.exclude.every((item) => parentBucketPath(item) === path.value))
const canChoose = computed(() => !blocked(path.value) && !sameFolder.value)

function enter(name: string) {
  const next = joinBucketPath(path.value, name)
  if (blocked(next)) return
  path.value = next
  load()
}

function goTo(next: string) {
  path.value = next
  load()
}

async function createFolder() {
  const name = newName.value.trim()
  if (!name) return
  error.value = ''
  try {
    await api(`/api/buckets/${props.bucketId}/ops`, { method: 'POST', body: { op: 'mkdir', path: joinBucketPath(path.value, name) } })
    newName.value = ''
    creating.value = false
    enter(name)
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Could not create the folder.')
  }
}
</script>

<template>
  <BucketModal :title="`${mode === 'move' ? 'Move' : 'Copy'} ${count} item${count > 1 ? 's' : ''} to…`" :width="520" @close="emit('close')">
    <nav class="crumbs" aria-label="Destination">
      <button type="button" @click="goTo('')">Bucket</button>
      <template v-for="crumb in crumbs" :key="crumb.path">
        <AppIcon name="chevronRight" :size="12" />
        <button type="button" @click="goTo(crumb.path)">{{ crumb.name }}</button>
      </template>
    </nav>

    <ul class="folders" role="listbox" aria-label="Folders">
      <li v-if="path">
        <button type="button" @click="goTo(parentBucketPath(path))"><AppIcon name="arrowUp" :size="14" /> <span>Up one level</span></button>
      </li>
      <li v-for="name in folders" :key="name">
        <button type="button" :disabled="blocked(joinBucketPath(path, name))" @click="enter(name)">
          <AppIcon name="folder" :size="14" /> <span>{{ name }}</span>
        </button>
      </li>
      <li v-if="loading" class="note">Loading…</li>
      <li v-else-if="!folders.length && !error" class="note">No sub-folders here.</li>
    </ul>
    <p v-if="error" class="error">{{ error }}</p>

    <form v-if="creating" class="new" @submit.prevent="createFolder">
      <input v-model="newName" type="text" placeholder="Folder name" maxlength="255" autofocus aria-label="New folder name">
      <button type="submit" class="btn btn-small btn-primary" :disabled="!newName.trim()">Create</button>
      <button type="button" class="btn btn-small" @click="creating = false">Cancel</button>
    </form>
    <button v-else type="button" class="btn btn-small add" @click="creating = true"><AppIcon name="folderPlus" :size="13" /> New folder here</button>

    <template #actions>
      <button type="button" class="btn btn-small" @click="emit('close')">Cancel</button>
      <button type="button" class="btn btn-small btn-primary" :disabled="!canChoose" @click="emit('choose', path)">{{ mode === 'move' ? 'Move' : 'Copy' }} here</button>
    </template>
  </BucketModal>
</template>

<style scoped>
.crumbs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  font-size: 12.5px;
}

.crumbs button {
  padding: 2px 5px;
  border-radius: 4px;
  color: var(--text);
}

.crumbs button:hover {
  background: var(--card-hover);
}

.folders {
  max-height: 260px;
  margin: 0;
  padding: 4px;
  overflow-y: auto;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.folders button {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 7px 9px;
  border-radius: 6px;
  text-align: left;
  color: var(--text);
}

.folders button:hover:not(:disabled) {
  background: var(--card-hover);
}

.folders button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.note {
  padding: 8px 10px;
  font-size: 12.5px;
}

.error {
  color: var(--danger);
}

.new {
  display: flex;
  gap: 8px;
}

.new input {
  flex: 1;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--bg);
  color: var(--text);
}

.add {
  align-self: flex-start;
}
</style>
