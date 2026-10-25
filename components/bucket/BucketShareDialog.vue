<script setup lang="ts">
// Liens publics d'un fichier : création (durée au choix), copie, révocation
interface Share { id: string, path: string, url: string, expiresAt: string | null, downloads: number, createdAt: string }

const props = defineProps<{ bucketId: string, path: string }>()
const emit = defineEmits<{ close: [] }>()
const { getToken } = useAuth()

const shares = ref<Share[]>([])
const loading = ref(true)
const busy = ref(false)
const error = ref('')
const duration = ref<number | 'never'>(1440)
const copied = ref('')

const DURATIONS: { value: number | 'never', label: string }[] = [
  { value: 60, label: '1 hour' },
  { value: 1440, label: '1 day' },
  { value: 10080, label: '7 days' },
  { value: 43200, label: '30 days' },
  { value: 'never', label: 'No expiry' },
]

async function api<T>(url: string, options: Record<string, unknown> = {}): Promise<T> {
  const token = await unref(getToken)().catch(() => null)
  return await $fetch<T>(url, { ...options, headers: token ? { Authorization: `Bearer ${token}` } : {} })
}

async function load() {
  try {
    const result = await api<{ shares: Share[] }>(`/api/buckets/${props.bucketId}/shares`)
    shares.value = result.shares.filter((share) => share.path === props.path)
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Could not load the links.')
  } finally {
    loading.value = false
  }
}
onMounted(load)

async function create() {
  busy.value = true
  error.value = ''
  try {
    await api(`/api/buckets/${props.bucketId}/shares`, { method: 'POST', body: { path: props.path, expiresInMinutes: duration.value === 'never' ? null : duration.value } })
    await load()
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Could not create the link.')
  } finally {
    busy.value = false
  }
}

async function revoke(share: Share) {
  busy.value = true
  error.value = ''
  try {
    await api(`/api/buckets/${props.bucketId}/shares/${share.id}`, { method: 'DELETE' })
    shares.value = shares.value.filter((item) => item.id !== share.id)
  } catch (cause) {
    error.value = apiErrorMessage(cause, 'Could not revoke the link.')
  } finally {
    busy.value = false
  }
}

async function copy(share: Share) {
  try { await navigator.clipboard.writeText(share.url) } catch { /* presse-papiers indisponible */ }
  copied.value = share.id
  setTimeout(() => { if (copied.value === share.id) copied.value = '' }, 1500)
}

function expiry(share: Share): string {
  if (!share.expiresAt) return 'no expiry'
  const left = new Date(share.expiresAt).getTime() - Date.now()
  if (left < 3_600_000) return `expires in ${Math.max(1, Math.round(left / 60_000))} min`
  if (left < 86_400_000) return `expires in ${Math.round(left / 3_600_000)} h`
  return `expires in ${Math.round(left / 86_400_000)} days`
}
</script>

<template>
  <BucketModal :title="`Share “${baseName(path)}”`" :width="560" :busy="busy" @close="emit('close')">
    <p>Anyone with a link can download this file, without signing in. Revoke a link at any time. Renaming or moving the file keeps its links working; deleting it removes them.</p>

    <p v-if="loading">Loading…</p>
    <ul v-else-if="shares.length" class="shares">
      <li v-for="share in shares" :key="share.id">
        <input type="text" readonly :value="share.url" aria-label="Public link" @focus="($event.target as HTMLInputElement).select()">
        <span class="meta">{{ share.downloads }} download{{ share.downloads === 1 ? '' : 's' }} · {{ expiry(share) }}</span>
        <button type="button" class="btn btn-small" @click="copy(share)">{{ copied === share.id ? 'Copied' : 'Copy' }}</button>
        <button type="button" class="btn btn-small danger" :disabled="busy" @click="revoke(share)">Revoke</button>
      </li>
    </ul>
    <p v-else class="empty">No public link for this file yet.</p>

    <div class="create">
      <label>
        <span>New link, valid for</span>
        <select v-model="duration" :disabled="busy">
          <option v-for="item in DURATIONS" :key="String(item.value)" :value="item.value">{{ item.label }}</option>
        </select>
      </label>
      <button type="button" class="btn btn-small btn-primary" :disabled="busy" @click="create"><AppIcon name="link" :size="13" /> Create link</button>
    </div>
    <p v-if="error" class="error">{{ error }}</p>
    <template #actions>
      <button type="button" class="btn btn-small" @click="emit('close')">Done</button>
    </template>
  </BucketModal>
</template>

<style scoped>
.shares {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.shares li {
  display: grid;
  grid-template-columns: 1fr auto auto;
  gap: 6px 8px;
  align-items: center;
}

.shares input {
  grid-column: 1 / -1;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--bg);
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--text);
}

.meta {
  font-size: 12px;
}

.btn.danger {
  color: var(--danger);
}

.create {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.create label {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
}

select {
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--bg);
  color: var(--text);
}

.empty {
  color: var(--muted);
}

.error {
  color: var(--danger);
}
</style>
