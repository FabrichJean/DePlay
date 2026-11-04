<script setup lang="ts">
interface CliToken {
  id: string
  name: string
  prefix: string
  createdAt: string
  lastUsedAt: string | null
  allowShell: boolean
  allowAdmin?: boolean
  expiresAt?: string | null
}

const { data: tokens, refresh } = await useFetch<CliToken[]>('/api/tokens', { key: 'cli-tokens', default: () => [] })

const name = ref('')
const allowShell = ref(false)
const allowAdmin = ref(false)
const { data: platform } = usePlatform()
const isAdmin = computed(() => Boolean(platform.value?.admin))
const creating = ref(false)
const error = ref('')
// Jeton en clair, affiché une seule fois juste après sa création
const created = ref<{ name: string, token: string } | null>(null)
const copied = ref('')
const confirmingId = ref('')

const loginCommand = computed(() => (created.value ? `npx deplay-cli login --token ${created.value.token}` : ''))

async function createToken() {
  if (!name.value.trim() || creating.value) return
  creating.value = true
  error.value = ''
  try {
    const result = await $fetch<CliToken & { token: string }>('/api/tokens', { method: 'POST', body: { name: name.value, allowShell: allowShell.value, allowAdmin: isAdmin.value && allowAdmin.value } })
    created.value = { name: result.name, token: result.token }
    name.value = ''
    allowShell.value = false
    allowAdmin.value = false
    await refresh()
  } catch (err) {
    error.value = (err as { data?: { statusMessage?: string } }).data?.statusMessage || 'Could not create the token.'
  } finally {
    creating.value = false
  }
}

async function revoke(id: string) {
  if (confirmingId.value !== id) {
    confirmingId.value = id
    return
  }
  confirmingId.value = ''
  await $fetch(`/api/tokens/${id}`, { method: 'DELETE' })
  await refresh()
}

async function copy(text: string, what: string) {
  await navigator.clipboard.writeText(text)
  copied.value = what
  setTimeout(() => { if (copied.value === what) copied.value = '' }, 1500)
}

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never'
}
</script>

<template>
  <section class="card">
    <div class="head">
      <span class="ico"><AppIcon name="key" :size="18" /></span>
      <div>
        <h2 class="title">{{ $t('CLI tokens') }}</h2>
        <p class="muted">{{ $t('Deploy a local folder with') }} <code>{{ $t('npx deplay-cli deploy') }}</code>{{ $t('. A token gives access to your projects: keep it secret.') }}</p>
      </div>
    </div>

    <div v-if="created" class="reveal">
      <p class="reveal-title">{{ $t('Token “{0}” created — copy it now, it won\'t be shown again.', [created.name]) }}</p>
      <div class="code-row">
        <code>{{ created.token }}</code>
        <button type="button" class="btn small" @click="copy(created.token, 'token')">{{ $t(copied === 'token' ? 'Copied' : 'Copy') }}</button>
      </div>
      <p class="muted">{{ $t('Then, in your terminal:') }}</p>
      <div class="code-row">
        <code>{{ loginCommand }}</code>
        <button type="button" class="btn small" @click="copy(loginCommand, 'command')">{{ $t(copied === 'command' ? 'Copied' : 'Copy') }}</button>
      </div>
      <button type="button" class="link" @click="created = null">{{ $t('Done') }}</button>
    </div>

    <form class="create" @submit.prevent="createToken">
      <input v-model="name" type="text" maxlength="40" :placeholder="$t('Token name, e.g. MacBook')" :aria-label="$t('Token name')">
      <button type="submit" class="btn btn-primary" :disabled="!name.trim() || creating">
        {{ $t(creating ? 'Creating…' : 'Create token') }}
      </button>
    </form>
    <label class="shell-opt" :class="{ on: allowShell }">
      <input v-model="allowShell" type="checkbox">
      <span><b>{{ $t('Shell access') }}</b> {{ $t('Allow this token to open project shells (') }}<code>{{ $t('deplay shell') }}</code>{{ $t('). It then lets whoever holds it run code in your workspaces.') }}</span>
    </label>
    <label v-if="isAdmin" class="shell-opt admin-opt" :class="{ on: allowAdmin }">
      <input v-model="allowAdmin" type="checkbox">
      <span><b>{{ $t('Administration (Deplay for Android)') }}</b> {{ $t('Let the Android app manage the whole platform with this token. Valid for 30 days; the account must still be an administrator when it is used. Whoever holds it can manage every account: keep it on your phone only.') }}</span>
    </label>
    <p v-if="error" class="error">{{ error }}</p>

    <ul v-if="tokens?.length" class="list">
      <li v-for="token in tokens" :key="token.id">
        <span class="ico small"><AppIcon name="terminal" :size="15" /></span>
        <div class="meta">
          <p class="name">{{ token.name }}<span v-if="token.allowShell" class="tag">{{ $t('shell') }}</span><span v-if="token.allowAdmin" class="tag admin">{{ $t('admin') }}</span></p>
          <p class="muted"><code>{{ token.prefix }}…</code> {{ $t('· created {0} · last used {1}', [formatDate(token.createdAt), formatDate(token.lastUsedAt)]) }}<template v-if="token.expiresAt"> {{ $t('· expires {0}', [formatDate(token.expiresAt)]) }}</template></p>
        </div>
        <button type="button" class="btn small danger" @click="revoke(token.id)" @blur="confirmingId = ''">
          {{ $t(confirmingId === token.id ? 'Confirm revoke' : 'Revoke') }}
        </button>
      </li>
    </ul>
    <p v-else class="muted empty">{{ $t('No token yet.') }}</p>
  </section>
</template>

<style scoped>
.card {
  padding: 20px 22px;
  background: linear-gradient(180deg, var(--card-top) 0%, var(--card) 100%);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: inset 0 1px 0 var(--tint-1);
}

.head {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.ico {
  display: grid;
  place-items: center;
  flex: none;
  width: 38px;
  height: 38px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: var(--tint-1);
  color: var(--muted);
}

.ico.small {
  width: 32px;
  height: 32px;
  border-radius: 9px;
}

.tag {
  margin-left: 8px;
  padding: 1px 7px;
  border: 1px solid rgba(245, 158, 11, 0.4);
  border-radius: 999px;
  color: var(--warn);
  font-size: 11px;
  font-weight: 500;
  vertical-align: 1px;
}

.title {
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 4px;
}

.muted {
  color: var(--muted);
  font-size: 13px;
  line-height: 1.5;
}

code {
  font-family: var(--font-mono);
  font-size: 12px;
}

.reveal {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 16px;
  padding: 16px;
  border: 1px solid var(--primary-border);
  border-radius: var(--radius);
  background: var(--primary-soft);
}

.reveal-title {
  font-size: 13px;
  font-weight: 600;
}

.code-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 8px 8px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg);
}

.code-row code {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--text);
}

.link {
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: none;
  color: var(--primary);
  font-size: 13px;
  cursor: pointer;
}

.create {
  display: flex;
  gap: 10px;
  margin-top: 16px;
}

.create input {
  flex: 1;
  min-width: 0;
  height: 40px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg);
  color: var(--text);
  font: inherit;
  outline: 0;
}

.create input:focus {
  border-color: var(--primary-border);
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn.small {
  height: 32px;
  padding: 0 12px;
  font-size: 12.5px;
  flex-shrink: 0;
}

.btn.danger:hover {
  color: var(--danger);
  border-color: rgba(248, 113, 113, 0.4);
}

.error {
  margin-top: 8px;
  color: var(--danger);
  font-size: 13px;
}

.list {
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
}

.list li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 0;
  border-top: 1px solid var(--border);
}

.list li .btn {
  margin-left: auto;
}

.meta {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.name {
  font-weight: 600;
  font-size: 14px;
}

.empty {
  margin-top: 14px;
}

@media (max-width: 640px) {
  .create {
    flex-direction: column;
  }
}
.shell-opt {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--muted);
  cursor: pointer;
}

.shell-opt.on {
  border-color: rgba(245, 158, 11, 0.4);
  background: rgba(245, 158, 11, 0.06);
}

.shell-opt b {
  display: block;
  color: var(--text);
  font-weight: 600;
}

.shell-opt.admin-opt.on {
  border-color: rgba(248, 113, 113, 0.45);
  background: rgba(248, 113, 113, 0.06);
}

.tag.admin {
  border-color: rgba(248, 113, 113, 0.45);
  color: var(--danger);
}

.shell-opt input {
  margin-top: 3px;
  accent-color: var(--primary);
}
</style>
