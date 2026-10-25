<script setup lang="ts">
import type { Project } from '~/types/project'
import type { BucketEntry, BucketInfo } from '~/utils/bucket-client'

// Explorateur de fichiers d'un bucket : parcourir, envoyer (fichiers, dossiers, glisser-déposer), aperçu, renommer,
// déplacer, copier, supprimer, télécharger (zip pour plusieurs), liens publics.
const route = useRoute()
const router = useRouter()
const id = String(route.params.id)
const { isLoaded, isSignedIn, getToken } = useAuth()

const { data: project } = await useFetch<Project>(`/api/projects/${id}`, { key: `project:${id}` })
if (!project.value || project.value.type !== 'bucket') {
  throw createError({ statusCode: 404, statusMessage: 'Bucket not found', fatal: true })
}
useHead({ title: () => `${project.value?.name ?? 'Bucket'} · Deplay` })

// ───────────── appels API (jeton frais à chaque appel : une session ouverte longtemps reste valide) ─────────────
async function api<T>(url: string, options: Record<string, unknown> = {}): Promise<T> {
  const token = await unref(getToken)().catch(() => null)
  return await $fetch<T>(url, { ...options, headers: token ? { Authorization: `Bearer ${token}` } : {} })
}

// ───────────── navigation ─────────────
const currentPath = computed(() => {
  const raw = route.query.path
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === 'string' ? value.split('/').filter(Boolean).join('/') : ''
})
const crumbs = computed(() => {
  const parts = currentPath.value ? currentPath.value.split('/') : []
  return parts.map((name, index) => ({ name, path: parts.slice(0, index + 1).join('/') }))
})

function openFolder(path: string) {
  router.push({ query: path ? { path } : {} })
}

// ───────────── contenu ─────────────
const info = ref<BucketInfo | null>(null)
const entries = ref<BucketEntry[]>([])
const truncated = ref(false)
const loading = ref(true)
const loadError = ref('')
const notice = ref('')
let loadToken = 0

async function loadInfo() {
  try { info.value = await api<BucketInfo>(`/api/buckets/${id}/info`) } catch { /* l'en-tête reste sans chiffres */ }
}

async function load() {
  const mine = ++loadToken
  loading.value = true
  loadError.value = ''
  try {
    const result = await api<{ entries: BucketEntry[], truncated: boolean }>(`/api/buckets/${id}/list`, { query: { path: currentPath.value } })
    if (mine !== loadToken) return
    entries.value = result.entries
    truncated.value = result.truncated
  } catch (cause) {
    if (mine !== loadToken) return
    const status = (cause as { statusCode?: number }).statusCode
    if (status === 404 && currentPath.value) { openFolder(parentBucketPath(currentPath.value)); return }
    loadError.value = apiErrorMessage(cause, 'Could not load this folder.')
    entries.value = []
  } finally {
    if (mine === loadToken) loading.value = false
  }
}

async function refresh() {
  // La liste des projets (barre latérale : stockage utilisé) suit les changements du bucket
  await Promise.all([load(), loadInfo(), refreshNuxtData('projects')])
  if (searching.value) await runSearch()
}

let refreshTimer: ReturnType<typeof setTimeout> | undefined
function refreshSoon() {
  clearTimeout(refreshTimer)
  refreshTimer = setTimeout(refresh, 250)
}

// ───────────── tri, recherche ─────────────
const sortKey = ref<'name' | 'size' | 'mtime'>('name')
const sortAsc = ref(true)
function sortBy(key: 'name' | 'size' | 'mtime') {
  if (sortKey.value === key) sortAsc.value = !sortAsc.value
  else { sortKey.value = key; sortAsc.value = key === 'name' }
}

function compare(a: BucketEntry, b: BucketEntry): number {
  if (a.type !== b.type) return a.type === 'folder' ? -1 : 1
  let result = 0
  if (sortKey.value === 'name') result = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  else if (sortKey.value === 'size') result = a.size - b.size
  else result = a.mtime - b.mtime
  return sortAsc.value ? result : -result
}

const searchTerm = ref('')
const searching = computed(() => searchTerm.value.trim().length > 0)
const results = ref<BucketEntry[]>([])
const searchTruncated = ref(false)
const searchBusy = ref(false)
let searchTimer: ReturnType<typeof setTimeout> | undefined
let searchToken = 0

async function runSearch() {
  const mine = ++searchToken
  searchBusy.value = true
  try {
    const found = await api<{ results: (BucketEntry & { path: string })[], truncated: boolean }>(`/api/buckets/${id}/search`, { query: { q: searchTerm.value.trim(), path: currentPath.value } })
    if (mine !== searchToken) return
    results.value = found.results.map((item) => ({ ...item, mime: null }))
    searchTruncated.value = found.truncated
  } catch (cause) {
    if (mine === searchToken) notice.value = apiErrorMessage(cause, 'Search failed.')
  } finally {
    if (mine === searchToken) searchBusy.value = false
  }
}
watch(searchTerm, () => {
  clearTimeout(searchTimer)
  if (!searching.value) { results.value = []; return }
  searchTimer = setTimeout(runSearch, 300)
})

const entryPath = (entry: BucketEntry): string => entry.path ?? joinBucketPath(currentPath.value, entry.name)
const visible = computed(() => (searching.value ? [...results.value].sort(compare) : [...entries.value].sort(compare)))
const files = computed(() => visible.value.filter((entry) => entry.type === 'file'))

// ───────────── sélection ─────────────
const selected = ref(new Set<string>())
let anchor = -1
const selectedEntries = computed(() => visible.value.filter((entry) => selected.value.has(entryPath(entry))))
const selectedPaths = computed(() => selectedEntries.value.map(entryPath))
const allSelected = computed(() => visible.value.length > 0 && selectedEntries.value.length === visible.value.length)

function clearSelection() { selected.value = new Set(); anchor = -1 }

function onRowClick(event: MouseEvent, entry: BucketEntry, index: number) {
  const path = entryPath(entry)
  const next = new Set(selected.value)
  if (event.shiftKey && anchor >= 0) {
    next.clear()
    const [from, to] = anchor < index ? [anchor, index] : [index, anchor]
    for (let i = from; i <= to; i++) next.add(entryPath(visible.value[i]))
  } else if (event.metaKey || event.ctrlKey) {
    if (next.has(path)) next.delete(path); else next.add(path)
    anchor = index
  } else {
    next.clear()
    next.add(path)
    anchor = index
  }
  selected.value = next
}

function toggleBox(entry: BucketEntry, index: number) {
  const next = new Set(selected.value)
  const path = entryPath(entry)
  if (next.has(path)) next.delete(path); else next.add(path)
  anchor = index
  selected.value = next
}

function toggleAll() {
  selected.value = allSelected.value ? new Set() : new Set(visible.value.map(entryPath))
}

watch([currentPath], () => { clearSelection(); searchTerm.value = ''; results.value = []; load() })

// ───────────── ouvrir, aperçu ─────────────
const previewIndex = ref(-1)
const previewFiles = computed(() => files.value.map((entry) => ({ path: entryPath(entry), entry })))

function open(entry: BucketEntry) {
  if (entry.type === 'folder') { openFolder(entryPath(entry)); return }
  previewIndex.value = previewFiles.value.findIndex((item) => item.path === entryPath(entry))
}

// ───────────── téléchargement ─────────────
function startDownload(url: string) {
  const link = document.createElement('a')
  link.href = url
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

function download(paths: string[]) {
  const picked = paths.map((path) => visible.value.find((entry) => entryPath(entry) === path) ?? previewFiles.value.find((item) => item.path === path)?.entry)
  if (paths.length === 1 && picked[0]?.type === 'file') startDownload(bucketFileUrl(id, paths[0], true))
  else startDownload(bucketZipUrl(id, paths))
}

// ───────────── opérations ─────────────
type DialogName = '' | 'newFolder' | 'rename' | 'delete' | 'move' | 'copy' | 'share' | 'conflict'
const dialog = ref<DialogName>('')
const busy = ref(false)
const dialogError = ref('')
const folderName = ref('')
const renameTarget = ref('')
const renameName = ref('')
const deleteTargets = ref<string[]>([])
const shareTarget = ref('')
const pickerPaths = ref<string[]>([])
const conflictInfo = ref<{ op: 'move' | 'copy', to: string, paths: string[] } | null>(null)

interface OpResult { path: string, ok: boolean, error?: string, code?: string, newPath?: string }

function closeDialog() { if (!busy.value) { dialog.value = ''; dialogError.value = '' } }

function openNewFolder() { folderName.value = ''; dialogError.value = ''; dialog.value = 'newFolder' }

async function createFolder() {
  const name = folderName.value.trim()
  if (!name) return
  if (/[\\/]/.test(name) || name === '.' || name === '..') {
    dialogError.value = 'A name cannot contain “/” or “\\”.'
    return
  }
  busy.value = true
  dialogError.value = ''
  try {
    await api(`/api/buckets/${id}/ops`, { method: 'POST', body: { op: 'mkdir', path: joinBucketPath(currentPath.value, name) } })
    busy.value = false
    dialog.value = ''
    await refresh()
  } catch (cause) {
    dialogError.value = apiErrorMessage(cause, 'Could not create the folder.')
  } finally {
    busy.value = false
  }
}

function openRename(path: string) {
  renameTarget.value = path
  renameName.value = baseName(path)
  dialogError.value = ''
  previewIndex.value = -1
  dialog.value = 'rename'
}

async function rename() {
  const name = renameName.value.trim()
  if (!name || name === baseName(renameTarget.value)) { closeDialog(); return }
  if (/[\\/]/.test(name) || name === '.' || name === '..') {
    dialogError.value = 'A name cannot contain “/” or “\\”.'
    return
  }
  busy.value = true
  dialogError.value = ''
  try {
    await api(`/api/buckets/${id}/ops`, { method: 'POST', body: { op: 'rename', path: renameTarget.value, name } })
    busy.value = false
    dialog.value = ''
    clearSelection()
    await refresh()
  } catch (cause) {
    dialogError.value = apiErrorMessage(cause, 'Could not rename.')
  } finally {
    busy.value = false
  }
}

function openDelete(paths: string[]) {
  deleteTargets.value = paths
  dialogError.value = ''
  previewIndex.value = -1
  dialog.value = 'delete'
}

const deleteSummary = computed(() => {
  const items = deleteTargets.value.map((path) => visible.value.find((entry) => entryPath(entry) === path)).filter((entry): entry is BucketEntry => Boolean(entry))
  const folders = items.filter((entry) => entry.type === 'folder').length
  return { count: deleteTargets.value.length, folders, name: deleteTargets.value.length === 1 ? baseName(deleteTargets.value[0]) : '' }
})

async function remove() {
  busy.value = true
  dialogError.value = ''
  try {
    const answer = await api<{ results: OpResult[] }>(`/api/buckets/${id}/ops`, { method: 'POST', body: { op: 'delete', paths: deleteTargets.value } })
    const failed = answer.results.filter((result) => !result.ok)
    busy.value = false
    dialog.value = ''
    if (failed.length) notice.value = `${failed.length} item${failed.length > 1 ? 's' : ''} could not be deleted: ${failed[0].error}`
    clearSelection()
    await refresh()
  } catch (cause) {
    dialogError.value = apiErrorMessage(cause, 'Could not delete.')
  } finally {
    busy.value = false
  }
}

function openPicker(mode: 'move' | 'copy', paths: string[]) {
  pickerPaths.value = paths
  dialogError.value = ''
  dialog.value = mode
}

async function runTransfer(op: 'move' | 'copy', to: string, paths: string[], onConflict: 'fail' | 'overwrite' | 'keep-both' = 'fail') {
  busy.value = true
  try {
    const answer = await api<{ results: OpResult[] }>(`/api/buckets/${id}/ops`, { method: 'POST', body: { op, paths, to, onConflict } })
    const clashes = answer.results.filter((result) => !result.ok && result.code === 'exists')
    const other = answer.results.filter((result) => !result.ok && result.code !== 'exists')
    clearSelection()
    if (other.length) notice.value = `${other.length} item${other.length > 1 ? 's' : ''} could not be ${op === 'move' ? 'moved' : 'copied'}: ${other[0].error}`
    busy.value = false
    if (clashes.length) {
      conflictInfo.value = { op, to, paths: clashes.map((result) => result.path) }
      dialog.value = 'conflict'
    } else {
      dialog.value = ''
    }
    await refresh()
  } catch (cause) {
    busy.value = false
    dialog.value = ''
    notice.value = apiErrorMessage(cause, `Could not ${op}.`)
  } finally {
    busy.value = false
  }
}

async function resolveConflict(choice: 'overwrite' | 'keep-both' | 'skip') {
  const pending = conflictInfo.value
  if (!pending || choice === 'skip') { conflictInfo.value = null; dialog.value = ''; return }
  conflictInfo.value = null
  await runTransfer(pending.op, pending.to, pending.paths, choice)
}

function openShare(path: string) { previewIndex.value = -1; shareTarget.value = path; dialog.value = 'share' }

// ───────────── envoi ─────────────
const uploads = ref<{ add: (items: { file: File, path: string }[]) => void } | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const folderInput = ref<HTMLInputElement | null>(null)

function queueFiles(items: { file: File, relative: string }[], into = currentPath.value) {
  if (!items.length) return
  uploads.value?.add(items.map(({ file, relative }) => ({ file, path: joinBucketPath(into, relative) })))
}

function onPickFiles(event: Event) {
  const input = event.target as HTMLInputElement
  queueFiles(Array.from(input.files ?? []).map((file) => ({ file, relative: file.name })))
  input.value = ''
}

function onPickFolder(event: Event) {
  const input = event.target as HTMLInputElement
  queueFiles(Array.from(input.files ?? []).map((file) => ({ file, relative: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name })))
  input.value = ''
}

// Glisser-déposer : fichiers et dossiers (lus récursivement)
type FsEntry = { isFile: boolean, isDirectory: boolean, name: string, file?: (ok: (file: File) => void, fail: (error: unknown) => void) => void, createReader?: () => { readEntries: (ok: (items: FsEntry[]) => void, fail: (error: unknown) => void) => void } }

async function readDirectory(entry: FsEntry, prefix: string, out: { file: File, relative: string }[]) {
  const reader = entry.createReader?.()
  if (!reader) return
  for (;;) {
    const batch = await new Promise<FsEntry[]>((ok, fail) => reader.readEntries(ok, fail))
    if (!batch.length) break
    for (const child of batch) await walkEntry(child, `${prefix}${entry.name}/`, out)
  }
}

async function walkEntry(entry: FsEntry, prefix: string, out: { file: File, relative: string }[]) {
  if (entry.isFile && entry.file) {
    const file = await new Promise<File>((ok, fail) => entry.file!(ok, fail))
    out.push({ file, relative: `${prefix}${entry.name}` })
  } else if (entry.isDirectory) {
    await readDirectory(entry, prefix, out)
  }
}

async function collectDropped(transfer: DataTransfer): Promise<{ file: File, relative: string }[]> {
  // Les entrées doivent être lues tout de suite : après le premier « await », le navigateur les invalide
  const roots: FsEntry[] = []
  const loose: File[] = []
  for (const item of Array.from(transfer.items ?? [])) {
    if (item.kind !== 'file') continue
    const entry = (item as DataTransferItem & { webkitGetAsEntry?: () => FsEntry | null }).webkitGetAsEntry?.()
    if (entry) roots.push(entry)
    else { const file = item.getAsFile(); if (file) loose.push(file) }
  }
  const out: { file: File, relative: string }[] = loose.map((file) => ({ file, relative: file.name }))
  for (const root of roots) await walkEntry(root, '', out)
  return out
}

const dragDepth = ref(0)
const dropFolder = ref('')
const isFileDrag = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files')
const isInternalDrag = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('application/x-bucket-paths')

function onDragEnter(event: DragEvent) { if (isFileDrag(event)) dragDepth.value++ }
function onDragLeave(event: DragEvent) { if (isFileDrag(event)) dragDepth.value = Math.max(0, dragDepth.value - 1) }
function onDragOver(event: DragEvent) { if (isFileDrag(event)) event.preventDefault() }
async function onDrop(event: DragEvent) {
  if (!isFileDrag(event) || !event.dataTransfer) return
  event.preventDefault()
  dragDepth.value = 0
  const target = dropFolder.value
  dropFolder.value = ''
  queueFiles(await collectDropped(event.dataTransfer), target || currentPath.value)
}

// Déplacer en glissant des lignes sur un dossier
function onRowDragStart(event: DragEvent, entry: BucketEntry) {
  const path = entryPath(entry)
  const paths = selected.value.has(path) ? selectedPaths.value : [path]
  event.dataTransfer?.setData('application/x-bucket-paths', JSON.stringify(paths))
  event.dataTransfer?.setData('text/plain', paths.join('\n'))
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function onFolderDragOver(event: DragEvent, entry: BucketEntry) {
  if (searching.value) return
  if (isFileDrag(event) || isInternalDrag(event)) { event.preventDefault(); dropFolder.value = entryPath(entry) }
}

async function onFolderDrop(event: DragEvent, entry: BucketEntry) {
  const folder = entryPath(entry)
  if (isInternalDrag(event)) {
    dropFolder.value = ''
    event.preventDefault()
    event.stopPropagation()
    const paths = (JSON.parse(event.dataTransfer?.getData('application/x-bucket-paths') || '[]') as string[]).filter((path) => path !== folder && !folder.startsWith(`${path}/`) && parentBucketPath(path) !== folder)
    if (paths.length) await runTransfer('move', folder, paths)
  }
  // Les fichiers déposés sur un dossier sont traités par onDrop (dossier de destination = dropFolder)
}

// ───────────── clavier ─────────────
function onKey(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  if (dialog.value || previewIndex.value >= 0 || target?.closest('input, textarea, select')) return
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') { event.preventDefault(); selected.value = new Set(visible.value.map(entryPath)) }
  else if (event.key === 'Escape') clearSelection()
  else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedPaths.value.length) { event.preventDefault(); openDelete(selectedPaths.value) }
  else if (event.key === 'F2' && selectedPaths.value.length === 1) { event.preventDefault(); openRename(selectedPaths.value[0]) }
  else if (event.key === 'Enter' && selectedEntries.value.length === 1) { event.preventDefault(); open(selectedEntries.value[0]) }
}

onMounted(() => {
  document.addEventListener('keydown', onKey)
  if (isSignedIn.value) refresh()
})
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
watch(isSignedIn, (signedIn) => { if (signedIn) refresh() })

const usagePercent = computed(() => (info.value ? Math.min(100, Math.round((info.value.accountUsedBytes / info.value.quotaBytes) * 100)) : 0))
const sortMark = (key: 'name' | 'size' | 'mtime') => (sortKey.value === key ? (sortAsc.value ? '↑' : '↓') : '')

function onPreviewAction(name: 'download' | 'share' | 'rename' | 'delete', path: string) {
  if (name === 'download') download([path])
  else if (name === 'share') openShare(path)
  else if (name === 'rename') openRename(path)
  else openDelete([path])
}
</script>

<template>
  <div
    v-if="isSignedIn"
    class="page"
    @dragenter="onDragEnter"
    @dragleave="onDragLeave"
    @dragover="onDragOver"
    @drop="onDrop"
  >
    <header class="head">
      <div class="title-row">
        <div>
          <p class="kicker"><AppIcon name="database" :size="13" /> Bucket</p>
          <h1>{{ project?.name }}</h1>
        </div>
        <div class="actions">
          <button type="button" class="btn" @click="openNewFolder"><AppIcon name="folderPlus" :size="15" /> New folder</button>
          <button type="button" class="btn" @click="folderInput?.click()"><AppIcon name="upload" :size="15" /> Upload folder</button>
          <button type="button" class="btn btn-primary" @click="fileInput?.click()"><AppIcon name="upload" :size="15" /> Upload files</button>
          <input ref="fileInput" type="file" multiple hidden @change="onPickFiles">
          <input ref="folderInput" type="file" webkitdirectory hidden @change="onPickFolder">
        </div>
      </div>
      <div v-if="info" class="usage">
        <span><strong>{{ formatSize(info.bytes) }}</strong> in {{ info.files }} file{{ info.files === 1 ? '' : 's' }}</span>
        <span class="meter" :title="`${formatSize(info.accountUsedBytes)} of ${formatSize(info.quotaBytes)} used by your account`"><i :style="{ width: `${usagePercent}%` }" :class="{ high: usagePercent >= 90 }" /></span>
        <span>{{ formatSize(info.accountUsedBytes) }} / {{ formatSize(info.quotaBytes) }} · files up to {{ formatSize(info.maxFileBytes) }}</span>
      </div>
    </header>

    <div class="bar">
      <nav class="crumbs" aria-label="Path">
        <button type="button" :class="{ last: !crumbs.length }" @click="openFolder('')">{{ project?.name }}</button>
        <template v-for="(crumb, index) in crumbs" :key="crumb.path">
          <AppIcon name="chevronRight" :size="13" />
          <button type="button" :class="{ last: index === crumbs.length - 1 }" @click="openFolder(crumb.path)">{{ crumb.name }}</button>
        </template>
      </nav>
      <label class="search">
        <AppIcon name="search" :size="15" />
        <input v-model="searchTerm" type="search" :placeholder="currentPath ? 'Search in this folder…' : 'Search this bucket…'" aria-label="Search files">
      </label>
    </div>

    <div v-if="selectedEntries.length" class="selection" role="toolbar" aria-label="Selection">
      <span>{{ selectedEntries.length }} selected</span>
      <button type="button" class="btn btn-small" @click="download(selectedPaths)"><AppIcon name="download" :size="13" /> Download{{ selectedEntries.length > 1 || selectedEntries[0].type === 'folder' ? ' (zip)' : '' }}</button>
      <button v-if="selectedEntries.length === 1" type="button" class="btn btn-small" @click="openRename(selectedPaths[0])"><AppIcon name="edit" :size="13" /> Rename</button>
      <button type="button" class="btn btn-small" @click="openPicker('move', selectedPaths)"><AppIcon name="move" :size="13" /> Move</button>
      <button type="button" class="btn btn-small" @click="openPicker('copy', selectedPaths)"><AppIcon name="copy" :size="13" /> Copy</button>
      <button v-if="selectedEntries.length === 1 && selectedEntries[0].type === 'file'" type="button" class="btn btn-small" @click="openShare(selectedPaths[0])"><AppIcon name="link" :size="13" /> Share</button>
      <button type="button" class="btn btn-small btn-danger" @click="openDelete(selectedPaths)"><AppIcon name="trash" :size="13" /> Delete</button>
      <button type="button" class="clear" @click="clearSelection">Clear</button>
    </div>

    <p v-if="notice" class="notice" role="status">{{ notice }} <button type="button" @click="notice = ''">Dismiss</button></p>
    <p v-if="loadError" class="notice bad" role="alert">{{ loadError }} <button type="button" @click="refresh">Try again</button></p>

    <section class="table" :class="{ 'is-dragging': dragDepth > 0 }" aria-label="Files">
      <div class="row head-row" role="row">
        <span class="check"><input type="checkbox" :checked="allSelected" :disabled="!visible.length" aria-label="Select all" @change="toggleAll"></span>
        <button type="button" class="col name" @click="sortBy('name')">Name {{ sortMark('name') }}</button>
        <button type="button" class="col size" @click="sortBy('size')">Size {{ sortMark('size') }}</button>
        <button type="button" class="col mtime" @click="sortBy('mtime')">Modified {{ sortMark('mtime') }}</button>
        <span class="more" />
      </div>

      <div v-if="loading && !visible.length" class="state">Loading…</div>
      <div v-else-if="searching && searchBusy && !visible.length" class="state">Searching…</div>
      <div v-else-if="!visible.length && searching" class="state">No file or folder named “{{ searchTerm.trim() }}”.</div>
      <div v-else-if="!visible.length" class="state empty">
        <AppIcon name="upload" :size="26" />
        <p><strong>This folder is empty.</strong></p>
        <p>Drop files or folders here, or use the buttons above.</p>
      </div>

      <div
        v-for="(entry, index) in visible"
        :key="entryPath(entry)"
        class="row"
        :class="{ selected: selected.has(entryPath(entry)), 'drop-target': dropFolder === entryPath(entry) }"
        role="row"
        draggable="true"
        @click="onRowClick($event, entry, index)"
        @dblclick="open(entry)"
        @dragstart="onRowDragStart($event, entry)"
        @dragover="entry.type === 'folder' && onFolderDragOver($event, entry)"
        @dragleave="dropFolder === entryPath(entry) && (dropFolder = '')"
        @drop="entry.type === 'folder' && onFolderDrop($event, entry)"
      >
        <span class="check" @click.stop><input type="checkbox" :checked="selected.has(entryPath(entry))" :aria-label="`Select ${entry.name}`" @change="toggleBox(entry, index)"></span>
        <span class="col name">
          <AppIcon :name="iconFor(entry)" :size="17" :class="['type', entry.type, entry.preview]" />
          <button type="button" class="open" :title="entryPath(entry)" @click.stop="open(entry)">{{ entry.name }}</button>
          <button v-if="searching" type="button" class="where" @click.stop="openFolder(parentBucketPath(entryPath(entry)))">{{ parentBucketPath(entryPath(entry)) || '/' }}</button>
        </span>
        <span class="col size">{{ entry.type === 'folder' ? '—' : formatSize(entry.size) }}</span>
        <span class="col mtime">{{ formatModified(entry.mtime) }}</span>
        <span class="more" @click.stop>
          <button v-if="entry.type === 'file'" type="button" class="mini" :aria-label="`Download ${entry.name}`" title="Download" @click="download([entryPath(entry)])"><AppIcon name="download" :size="14" /></button>
          <button v-if="entry.type === 'file'" type="button" class="mini" :aria-label="`Share ${entry.name}`" title="Share" @click="openShare(entryPath(entry))"><AppIcon name="link" :size="14" /></button>
          <button type="button" class="mini" :aria-label="`Rename ${entry.name}`" title="Rename" @click="openRename(entryPath(entry))"><AppIcon name="edit" :size="14" /></button>
          <button type="button" class="mini danger" :aria-label="`Delete ${entry.name}`" title="Delete" @click="openDelete([entryPath(entry)])"><AppIcon name="trash" :size="14" /></button>
        </span>
      </div>
      <p v-if="truncated" class="note">This folder has more than {{ entries.length }} items: only the first ones are shown. Use the search to find the others.</p>
      <p v-if="searching && searchTruncated" class="note">Showing the first {{ results.length }} matches. Refine your search.</p>

      <div v-if="dragDepth > 0" class="dropzone"><AppIcon name="upload" :size="30" /><p>Drop to upload to <strong>{{ dropFolder ? baseName(dropFolder) : (currentPath ? baseName(currentPath) : project?.name) }}</strong></p></div>
    </section>

    <BucketUploads ref="uploads" :bucket-id="id" :max-file-bytes="info?.maxFileBytes ?? 100 * 1024 * 1024" @uploaded="refreshSoon" @idle="refresh" />

    <BucketPreview v-if="previewIndex >= 0" v-model:index="previewIndex" :bucket-id="id" :files="previewFiles" @close="previewIndex = -1" @action="onPreviewAction" />

    <BucketModal v-if="dialog === 'newFolder'" title="New folder" :busy="busy" @close="closeDialog">
      <form id="new-folder" @submit.prevent="createFolder">
        <label class="field"><span>Name</span><input v-model="folderName" type="text" maxlength="255" autofocus autocomplete="off" placeholder="my-folder"></label>
      </form>
      <p v-if="dialogError" class="error">{{ dialogError }}</p>
      <template #actions>
        <button type="button" class="btn btn-small" :disabled="busy" @click="closeDialog">Cancel</button>
        <button type="submit" form="new-folder" class="btn btn-small btn-primary" :disabled="busy || !folderName.trim()">{{ busy ? 'Creating…' : 'Create' }}</button>
      </template>
    </BucketModal>

    <BucketModal v-if="dialog === 'rename'" title="Rename" :busy="busy" @close="closeDialog">
      <form id="rename" @submit.prevent="rename">
        <label class="field"><span>New name</span><input v-model="renameName" type="text" maxlength="255" autofocus autocomplete="off" @focus="($event.target as HTMLInputElement).select()"></label>
      </form>
      <p v-if="dialogError" class="error">{{ dialogError }}</p>
      <template #actions>
        <button type="button" class="btn btn-small" :disabled="busy" @click="closeDialog">Cancel</button>
        <button type="submit" form="rename" class="btn btn-small btn-primary" :disabled="busy || !renameName.trim()">{{ busy ? 'Renaming…' : 'Rename' }}</button>
      </template>
    </BucketModal>

    <BucketModal v-if="dialog === 'delete'" title="Delete" :busy="busy" @close="closeDialog">
      <p v-if="deleteSummary.count === 1">Delete <strong>{{ deleteSummary.name }}</strong>{{ deleteSummary.folders ? ' and everything inside it' : '' }}? This cannot be undone.</p>
      <p v-else>Delete <strong>{{ deleteSummary.count }} items</strong>{{ deleteSummary.folders ? ` (${deleteSummary.folders} folder${deleteSummary.folders > 1 ? 's' : ''} with their content)` : '' }}? This cannot be undone.</p>
      <p v-if="dialogError" class="error">{{ dialogError }}</p>
      <template #actions>
        <button type="button" class="btn btn-small" :disabled="busy" @click="closeDialog">Cancel</button>
        <button type="button" class="btn btn-small btn-danger" :disabled="busy" @click="remove">{{ busy ? 'Deleting…' : 'Delete' }}</button>
      </template>
    </BucketModal>

    <BucketFolderPicker
      v-if="dialog === 'move' || dialog === 'copy'"
      :bucket-id="id"
      :mode="dialog"
      :count="pickerPaths.length"
      :exclude="pickerPaths"
      :start-path="currentPath"
      @close="closeDialog"
      @choose="(to) => runTransfer(dialog as 'move' | 'copy', to, pickerPaths)"
    />

    <BucketModal v-if="dialog === 'conflict' && conflictInfo" title="Already there" @close="resolveConflict('skip')">
      <p>{{ conflictInfo.paths.length }} item{{ conflictInfo.paths.length > 1 ? 's' : '' }} with the same name already exist{{ conflictInfo.paths.length > 1 ? '' : 's' }} in the destination folder.</p>
      <template #actions>
        <button type="button" class="btn btn-small" @click="resolveConflict('skip')">Skip</button>
        <button type="button" class="btn btn-small" @click="resolveConflict('keep-both')">Keep both</button>
        <button type="button" class="btn btn-small btn-danger" @click="resolveConflict('overwrite')">Replace files</button>
      </template>
    </BucketModal>

    <BucketShareDialog v-if="dialog === 'share'" :bucket-id="id" :path="shareTarget" @close="dialog = ''" />
  </div>

  <LandingHero v-else-if="isLoaded" />
</template>

<style scoped>
.page {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.title-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.kicker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
}

h1 {
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.025em;
}

.actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.usage {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 10px;
  font-size: 12.5px;
  color: var(--muted);
  flex-wrap: wrap;
}

.usage strong {
  color: var(--text);
}

.meter {
  width: 140px;
  height: 5px;
  border-radius: 3px;
  background: var(--border);
  overflow: hidden;
}

.meter i {
  display: block;
  height: 100%;
  background: var(--primary);
}

.meter i.high {
  background: var(--warn);
}

.bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.crumbs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px;
  font-size: 13.5px;
  color: var(--muted);
}

.crumbs button {
  padding: 3px 7px;
  border-radius: 6px;
  color: var(--muted);
}

.crumbs button:hover {
  background: var(--card-hover);
  color: var(--text);
}

.crumbs button.last {
  color: var(--text);
  font-weight: 600;
}

.search {
  display: flex;
  align-items: center;
  gap: 8px;
  width: min(300px, 100%);
  height: 34px;
  padding: 0 11px;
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
}

.selection {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border: 1px solid var(--primary-border);
  border-radius: var(--radius);
  background: var(--primary-soft);
  font-size: 13px;
}

.selection > span {
  margin-right: 6px;
  font-weight: 600;
}

.clear {
  margin-left: auto;
  padding: 2px 6px;
  font-size: 12.5px;
  color: var(--muted);
}

.notice {
  padding: 9px 13px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  background: rgba(255, 255, 255, 0.03);
  font-size: 13px;
  color: var(--text);
}

.notice.bad {
  border-color: rgba(248, 113, 113, 0.4);
  color: var(--danger);
}

.notice button {
  margin-left: 8px;
  color: var(--primary);
}

.table {
  position: relative;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card);
  overflow: hidden;
}

.table.is-dragging {
  border-color: var(--primary);
}

.row {
  display: grid;
  grid-template-columns: 38px minmax(0, 1fr) 90px 120px 138px;
  align-items: center;
  min-height: 42px;
  padding: 0 8px;
  border-top: 1px solid var(--border);
  user-select: none;
}

.head-row {
  min-height: 36px;
  border-top: 0;
  font-size: 12px;
  color: var(--muted);
}

.row:not(.head-row):hover {
  background: var(--card-hover);
}

.row.selected {
  background: var(--primary-soft);
}

.row.drop-target {
  outline: 1px dashed var(--primary);
  outline-offset: -2px;
  background: var(--primary-soft);
}

.check {
  display: grid;
  place-items: center;
}

.check input {
  accent-color: var(--primary);
}

.col {
  min-width: 0;
  padding: 0 8px;
  font-size: 13px;
  text-align: left;
}

button.col {
  color: var(--muted);
}

button.col:hover {
  color: var(--text);
}

.col.name {
  display: flex;
  align-items: center;
  gap: 10px;
}

.col.size,
.col.mtime {
  color: var(--muted);
  font-size: 12.5px;
}

.open {
  min-width: 0;
  overflow: hidden;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text);
}

.open:hover {
  color: var(--primary);
  text-decoration: underline;
}

.where {
  flex-shrink: 0;
  max-width: 40%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11.5px;
  color: var(--muted);
}

.type {
  flex-shrink: 0;
  color: var(--muted);
}

.type.folder {
  color: #f0b429;
}

.type.image {
  color: #22c78a;
}

.type.video {
  color: #c084fc;
}

.type.audio {
  color: #f472b6;
}

.more {
  display: flex;
  justify-content: flex-end;
  gap: 2px;
  opacity: 0;
}

.row:hover .more,
.row.selected .more,
.row:focus-within .more {
  opacity: 1;
}

.mini {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 6px;
  color: var(--muted);
}

.mini:hover {
  background: var(--border);
  color: var(--text);
}

.mini.danger:hover {
  color: var(--danger);
}

.state {
  padding: 40px 16px;
  text-align: center;
  font-size: 13px;
  color: var(--muted);
}

.state.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.state.empty strong {
  color: var(--text);
}

.note {
  padding: 10px 16px;
  border-top: 1px solid var(--border);
  font-size: 12.5px;
  color: var(--muted);
}

.dropzone {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: rgba(5, 5, 6, 0.86);
  border: 2px dashed var(--primary);
  border-radius: var(--radius-lg);
  color: var(--primary);
  pointer-events: none;
}

.error {
  color: var(--danger);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--muted);
}

.field input {
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--bg);
  font-size: 14px;
  color: var(--text);
}

.field input:focus {
  outline: 0;
  border-color: var(--primary-border);
}

@media (max-width: 760px) {
  .row {
    grid-template-columns: 34px minmax(0, 1fr) 40px;
  }

  .col.size,
  .col.mtime {
    display: none;
  }

  .more {
    opacity: 1;
  }

  .mini:not(.danger):not([title='Download']) {
    display: none;
  }

  .more {
    grid-column: 3;
  }
}
</style>
