<script setup lang="ts">
import type { BucketEntry } from '~/utils/bucket-client'
// Aperçu d'un fichier : image, PDF, vidéo, audio, texte ; navigation au clavier entre les fichiers du dossier
const props = defineProps<{ bucketId: string, files: { path: string, entry: BucketEntry }[], index: number }>()
const emit = defineEmits<{ close: [], 'update:index': [value: number], action: [name: 'download' | 'share' | 'rename' | 'delete', path: string] }>()

const { getToken } = useAuth()
const current = computed(() => props.files[props.index])
const kind = computed(() => current.value?.entry.preview ?? null)
const url = computed(() => (current.value ? bucketFileUrl(props.bucketId, current.value.path) : ''))

const TEXT_LIMIT = 256 * 1024
const text = ref('')
const textError = ref('')
const textLoading = ref(false)

async function loadText() {
  text.value = ''
  textError.value = ''
  if (kind.value !== 'text' || !current.value) return
  textLoading.value = true
  const requested = current.value.path
  try {
    const token = await unref(getToken)().catch(() => null)
    const response = await fetch(url.value, { headers: { Range: `bytes=0-${TEXT_LIMIT - 1}`, ...(token ? { Authorization: `Bearer ${token}` } : {}) } })
    if (!response.ok && response.status !== 206) throw new Error(`HTTP ${response.status}`)
    const content = await response.text()
    if (requested === current.value?.path) text.value = content
  } catch {
    textError.value = 'Could not read this file.'
  } finally {
    textLoading.value = false
  }
}
watch(() => current.value?.path, loadText, { immediate: true })

function step(delta: number) {
  const next = props.index + delta
  if (next >= 0 && next < props.files.length) emit('update:index', next)
}

function onKey(event: KeyboardEvent) {
  if ((event.target as HTMLElement)?.closest('input, textarea')) return
  if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1) }
  else if (event.key === 'ArrowRight') { event.preventDefault(); step(1) }
  else if (event.key === 'Escape') { event.stopPropagation(); emit('close') }
}
onMounted(() => document.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => document.removeEventListener('keydown', onKey, true))
</script>

<template>
  <Teleport to="body">
    <div v-if="current" class="preview" role="dialog" aria-modal="true" :aria-label="`Preview of ${current.entry.name}`" @mousedown.self="emit('close')">
      <header>
        <div class="who">
          <strong :title="current.path">{{ current.entry.name }}</strong>
          <span>{{ formatSize(current.entry.size) }} · {{ formatModified(current.entry.mtime) }}<template v-if="files.length > 1"> · {{ index + 1 }} / {{ files.length }}</template></span>
        </div>
        <div class="tools">
          <button type="button" class="btn btn-small" @click="emit('action', 'download', current.path)"><AppIcon name="download" :size="13" /> Download</button>
          <button type="button" class="btn btn-small" @click="emit('action', 'share', current.path)"><AppIcon name="link" :size="13" /> Share</button>
          <button type="button" class="btn btn-small" @click="emit('action', 'rename', current.path)"><AppIcon name="edit" :size="13" /> Rename</button>
          <button type="button" class="btn btn-small danger" @click="emit('action', 'delete', current.path)"><AppIcon name="trash" :size="13" /> Delete</button>
          <button type="button" class="close" aria-label="Close preview" @click="emit('close')"><AppIcon name="x" :size="18" /></button>
        </div>
      </header>

      <div class="stage" @mousedown.self="emit('close')">
        <button v-if="index > 0" type="button" class="nav prev" aria-label="Previous file" @click="step(-1)"><AppIcon name="arrowLeft" :size="20" /></button>
        <img v-if="kind === 'image'" :key="url" :src="url" :alt="current.entry.name">
        <iframe v-else-if="kind === 'pdf'" :key="url" :src="url" title="PDF preview" />
        <video v-else-if="kind === 'video'" :key="url" :src="url" controls preload="metadata" />
        <div v-else-if="kind === 'audio'" class="audio"><AppIcon name="music" :size="40" /><audio :key="url" :src="url" controls preload="metadata" /></div>
        <div v-else-if="kind === 'text'" class="text">
          <p v-if="textLoading" class="note">Loading…</p>
          <p v-else-if="textError" class="note bad">{{ textError }}</p>
          <template v-else>
            <pre>{{ text }}</pre>
            <p v-if="current.entry.size > TEXT_LIMIT" class="note">Showing the first {{ formatSize(TEXT_LIMIT) }}. Download the file to read the rest.</p>
          </template>
        </div>
        <div v-else class="none">
          <AppIcon name="file" :size="40" />
          <p>No preview for this type of file.</p>
          <button type="button" class="btn btn-primary" @click="emit('action', 'download', current.path)"><AppIcon name="download" :size="14" /> Download</button>
        </div>
        <button v-if="index < files.length - 1" type="button" class="nav next" aria-label="Next file" @click="step(1)"><AppIcon name="arrowRight" :size="20" /></button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.preview {
  position: fixed;
  inset: 0;
  z-index: 190;
  display: flex;
  flex-direction: column;
  background: rgba(3, 3, 5, 0.94);
}

header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 18px;
  border-bottom: 1px solid var(--border);
}

.who {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.who strong {
  overflow: hidden;
  font-size: 14px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.who span {
  font-size: 12px;
  color: var(--muted);
}

.tools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.btn.danger {
  color: var(--danger);
}

.close {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  color: var(--muted);
}

.close:hover {
  background: var(--card-hover);
  color: var(--text);
}

.stage {
  position: relative;
  flex: 1;
  display: grid;
  place-items: center;
  min-height: 0;
  padding: 20px 70px;
}

img,
video,
iframe {
  max-width: 100%;
  max-height: 100%;
  border: 0;
  border-radius: var(--radius);
}

iframe {
  width: 100%;
  height: 100%;
  background: #fff;
}

.audio,
.none {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  color: var(--muted);
}

.text {
  width: min(980px, 100%);
  max-height: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

pre {
  flex: 1;
  margin: 0;
  padding: 16px;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: #08080a;
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.note {
  font-size: 12.5px;
  color: var(--muted);
}

.note.bad {
  color: var(--danger);
}

.nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1px solid var(--border-strong);
  border-radius: 50%;
  background: rgba(11, 11, 13, 0.85);
}

.nav:hover {
  background: var(--card-hover);
}

.prev {
  left: 14px;
}

.next {
  right: 14px;
}

@media (max-width: 720px) {
  .stage {
    padding: 12px;
  }

  .nav {
    width: 36px;
    height: 36px;
  }
}
</style>
