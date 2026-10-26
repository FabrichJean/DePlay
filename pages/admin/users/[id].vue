<script setup lang="ts">
const route = useRoute()
const id = String(route.params.id)
useHead({ title: 'User · Administration · Deplay' })

const { data, refresh, error } = await useFetch<any>(`/api/admin/users/${id}`, { key: `admin-user:${id}` })
const { run, busy } = useAdminAction()

// ───────────── restrictions, limites, note ─────────────
const form = reactive({ shellDisabled: false, linksDisabled: false, note: '', storageQuotaMb: '', maxWebServices: '', maxShellProjects: '', maxBuckets: '', maxBuilds: '' })
function fillForm() {
  const account = data.value?.account
  form.shellDisabled = account?.shellDisabled ?? false
  form.linksDisabled = account?.linksDisabled ?? false
  form.note = account?.note ?? ''
  for (const key of ['storageQuotaMb', 'maxWebServices', 'maxShellProjects', 'maxBuckets', 'maxBuilds'] as const) {
    form[key] = account?.limits?.[key] != null ? String(account.limits[key]) : ''
  }
}
watch(data, fillForm, { immediate: true })

async function save() {
  const limits: Record<string, number | null> = {}
  for (const key of ['storageQuotaMb', 'maxWebServices', 'maxShellProjects', 'maxBuckets', 'maxBuilds'] as const) {
    limits[key] = form[key].trim() === '' ? null : Number(form[key])
  }
  const result = await run(`/api/admin/users/${id}`, { method: 'PATCH', body: { note: form.note, shellDisabled: form.shellDisabled, linksDisabled: form.linksDisabled, limits }, success: 'Saved.' })
  if (result) await refresh()
}

// ───────────── actions ─────────────
type Action = 'suspend' | 'unsuspend' | 'sign-out' | 'revoke-tokens' | 'ban' | 'unban' | 'delete' | 'close-shell' | null
const action = ref<Action>(null)
const deleteClerk = ref(false)
const email = computed(() => data.value?.user?.email || id)

async function confirmAction(payload: { reason: string, confirm: string }) {
  let result: unknown = null
  switch (action.value) {
    case 'suspend': result = await run(`/api/admin/users/${id}/suspend`, { body: { reason: payload.reason }, success: 'Account suspended.' }); break
    case 'unsuspend': result = await run(`/api/admin/users/${id}/unsuspend`, { success: 'Suspension lifted. The worker is putting the projects back online.' }); break
    case 'sign-out': result = await run(`/api/admin/users/${id}/sign-out`, { success: 'Signed out everywhere.' }); break
    case 'revoke-tokens': result = await run(`/api/admin/users/${id}/revoke-tokens`, { success: 'Tokens revoked.' }); break
    case 'ban': result = await run(`/api/admin/users/${id}/ban`, { body: { banned: true }, success: 'Account banned in Clerk.' }); break
    case 'unban': result = await run(`/api/admin/users/${id}/ban`, { body: { banned: false }, success: 'Ban lifted.' }); break
    case 'close-shell': result = await run('/api/admin/shells/kill', { body: { projectId: data.value.shellOpen.projectId }, success: 'Shell closed.' }); break
    case 'delete':
      result = await run(`/api/admin/users/${id}`, { method: 'DELETE', body: { confirm: payload.confirm, deleteAccount: deleteClerk.value }, success: 'Account data deleted.' })
      if (result) { await navigateTo('/admin/users'); action.value = null; return }
      break
  }
  action.value = null
  if (result) await refresh()
}

async function revokeToken(tokenId: string) {
  if (await run(`/api/admin/tokens/${tokenId}`, { method: 'DELETE', success: 'Token revoked.' })) await refresh()
}

const dialog = computed(() => {
  const labels: Record<string, { title: string, message: string, confirm: string, danger?: boolean, reason?: string, word?: string }> = {
    suspend: { title: 'Suspend this account', message: 'The account loses access to the API, its projects go offline, its shell closes and its sessions end. Files are kept.', confirm: 'Suspend', danger: true, reason: 'Reason (shown to the user)' },
    unsuspend: { title: 'Lift the suspension', message: 'The account can sign in again and its projects are put back online from their last deployment.', confirm: 'Lift suspension' },
    'sign-out': { title: 'Sign out everywhere', message: 'Every browser session of this account ends and its shell closes.', confirm: 'Sign out' },
    'revoke-tokens': { title: 'Revoke every CLI token', message: `${data.value?.tokens.length ?? 0} token(s) stop working immediately.`, confirm: 'Revoke all', danger: true },
    ban: { title: 'Ban in Clerk', message: 'The account can no longer sign in at all (stronger than a suspension, applies to every Clerk application).', confirm: 'Ban', danger: true },
    unban: { title: 'Lift the ban', message: 'The account can sign in again.', confirm: 'Lift ban' },
    'close-shell': { title: 'Close the open shell', message: 'The session, its tabs, its public links and its container are closed.', confirm: 'Close shell', danger: true },
    delete: { title: 'Delete the data of this account', message: `Every project, deployment, file, bucket, token and workspace of this account is deleted for good. This cannot be undone.`, confirm: 'Delete everything', danger: true, word: email.value },
  }
  return action.value ? labels[action.value] : null
})

const usageBar = computed(() => (data.value ? adminPercent(data.value.usage.storageBytes, data.value.usage.storageQuotaBytes) : 0))
const suspended = computed(() => Boolean(data.value?.account?.suspended))
</script>

<template>
  <div v-if="data" class="adm-page">
    <NuxtLink to="/admin/users" class="adm-muted back"><AppIcon name="arrowLeft" :size="13" /> Users</NuxtLink>

    <header class="adm-head">
      <div class="who">
        <span class="avatar">
          <img v-if="data.user?.imageUrl" :src="data.user.imageUrl" alt="" width="44" height="44" referrerpolicy="no-referrer">
          <template v-else>?</template>
        </span>
        <div>
          <h2>{{ data.user?.name ?? 'Unknown account' }}</h2>
          <p class="adm-sub">{{ data.user?.email || 'No e-mail' }} · <span class="adm-mono">{{ id }}</span></p>
          <p class="adm-actions" style="margin-top: 6px; gap: 4px">
            <AdminPill v-if="suspended" tone="danger" label="Suspended" />
            <AdminPill v-if="data.user?.banned" tone="danger" label="Banned in Clerk" />
            <AdminPill v-if="data.deletedInClerk" tone="warn" label="Deleted in Clerk" />
            <AdminPill v-if="data.admin" tone="info" label="Administrator" />
            <AdminPill v-if="data.user && !data.user.twoFactor" tone="muted" label="No 2FA" />
            <AdminPill v-if="data.user?.twoFactor" tone="ok" label="2FA on" />
          </p>
        </div>
      </div>
      <div class="adm-actions">
        <button v-if="!suspended" type="button" class="btn btn-small btn-ghost-danger" :disabled="data.admin" :title="data.admin ? 'Administrators cannot be suspended here' : ''" @click="action = 'suspend'">Suspend</button>
        <button v-else type="button" class="btn btn-small btn-primary" @click="action = 'unsuspend'">Lift suspension</button>
        <button type="button" class="btn btn-small" :disabled="!data.user" @click="action = 'sign-out'">Sign out everywhere</button>
        <button type="button" class="btn btn-small" :disabled="!data.tokens.length" @click="action = 'revoke-tokens'">Revoke tokens</button>
        <button v-if="!data.user?.banned" type="button" class="btn btn-small btn-ghost-danger" :disabled="!data.user || data.admin" @click="action = 'ban'">Ban</button>
        <button v-else type="button" class="btn btn-small" @click="action = 'unban'">Lift ban</button>
        <button type="button" class="btn btn-small btn-ghost-danger" :disabled="data.admin" @click="action = 'delete'">Delete data…</button>
      </div>
    </header>

    <div v-if="suspended" class="adm-banner danger" role="status">
      <AppIcon name="lock" :size="15" />
      <span>Suspended {{ adminAgo(data.account.suspendedAt) }}: {{ data.account.suspendedReason || 'no reason given' }}</span>
    </div>
    <div v-if="data.shellOpen" class="adm-banner info" role="status">
      <AppIcon name="terminal" :size="15" />
      <span style="flex: 1">A shell is open on <strong>{{ data.shellOpen.projectName }}</strong> since {{ adminAgo(data.shellOpen.startedAt) }} ({{ data.shellOpen.tabs }} tab(s), {{ data.shellOpen.links.length }} public link(s)).</span>
      <button type="button" class="btn btn-small btn-ghost-danger" @click="action = 'close-shell'">Close it</button>
    </div>

    <div class="adm-grid-2">
      <section class="adm-card">
        <h3>Identity (Clerk)</h3>
        <dl class="adm-kv">
          <div><dt>Created</dt><dd>{{ data.user ? adminDate(data.user.createdAt) : '—' }}</dd></div>
          <div><dt>Last sign-in</dt><dd>{{ adminAgo(data.user?.lastSignInAt) }}</dd></div>
          <div><dt>Last active</dt><dd>{{ adminAgo(data.user?.lastActiveAt) }}</dd></div>
          <div><dt>E-mail verified</dt><dd>{{ data.user?.emailVerified ? 'Yes' : 'No' }}</dd></div>
          <div><dt>Sign-in methods</dt><dd>{{ data.user?.providers.length ? data.user.providers.join(', ') : 'e-mail' }}</dd></div>
          <div><dt>Two-factor</dt><dd>{{ data.user?.twoFactor ? 'On' : 'Off' }}</dd></div>
        </dl>
      </section>

      <section class="adm-card">
        <h3>On the platform</h3>
        <p class="adm-muted" style="font-size: 12.5px">Storage {{ adminBytes(data.usage.storageBytes) }} of {{ adminBytes(data.usage.storageQuotaBytes) }}</p>
        <div class="adm-bar" :class="usageBar >= 90 ? 'danger' : usageBar >= 75 ? 'warn' : ''" style="margin: 6px 0 12px"><i :style="{ width: `${usageBar}%` }" /></div>
        <dl class="adm-kv">
          <div><dt>Websites</dt><dd>{{ data.usage.websites }}</dd></div>
          <div><dt>Web services</dt><dd>{{ data.usage.webServices }}</dd></div>
          <div><dt>Shells</dt><dd>{{ data.usage.shells }}</dd></div>
          <div><dt>Buckets</dt><dd>{{ data.usage.buckets }}</dd></div>
        </dl>
      </section>
    </div>

    <section class="adm-card">
      <h3>Restrictions, limits and note</h3>
      <form class="adm-page" style="gap: 14px" @submit.prevent="save">
        <div class="adm-form-grid">
          <label class="adm-check"><input v-model="form.shellDisabled" type="checkbox"><span>Shells turned off<br><span class="adm-muted">The account cannot open a terminal.</span></span></label>
          <label class="adm-check"><input v-model="form.linksDisabled" type="checkbox"><span>Public links turned off<br><span class="adm-muted">No shell preview links.</span></span></label>
        </div>
        <div class="adm-form-grid">
          <div class="adm-field"><label for="l-storage">Storage (MB)</label><input id="l-storage" v-model="form.storageQuotaMb" class="adm-input" type="number" min="1" :placeholder="`default ${data.defaults.storageQuotaMb}`"></div>
          <div class="adm-field"><label for="l-svc">Web services</label><input id="l-svc" v-model="form.maxWebServices" class="adm-input" type="number" min="0" :placeholder="`default ${data.defaults.maxWebServices}`"></div>
          <div class="adm-field"><label for="l-shell">Shell projects</label><input id="l-shell" v-model="form.maxShellProjects" class="adm-input" type="number" min="0" :placeholder="`default ${data.defaults.maxShellProjects}`"></div>
          <div class="adm-field"><label for="l-bkt">Buckets</label><input id="l-bkt" v-model="form.maxBuckets" class="adm-input" type="number" min="0" :placeholder="`default ${data.defaults.maxBuckets}`"></div>
          <div class="adm-field"><label for="l-bld">Concurrent builds</label><input id="l-bld" v-model="form.maxBuilds" class="adm-input" type="number" min="1" max="20" :placeholder="`default ${data.defaults.maxBuilds}`"></div>
        </div>
        <p class="adm-muted" style="font-size: 12px">Leave a limit empty to use the platform default. Lowering a limit never deletes what the account already has.</p>
        <div class="adm-field">
          <label for="note">Internal note (never shown to the user)</label>
          <textarea id="note" v-model="form.note" class="adm-textarea" rows="3" maxlength="2000" />
        </div>
        <div><button type="submit" class="btn btn-primary btn-small" :disabled="busy">Save</button></div>
      </form>
    </section>

    <section class="adm-card">
      <div class="adm-card-head"><h3>Projects ({{ data.projects.length }})</h3></div>
      <div v-if="data.projects.length" class="adm-scroll">
        <table class="adm-table">
          <thead><tr><th>Name</th><th>Type</th><th>Status</th><th class="num">Size</th><th>Updated</th></tr></thead>
          <tbody>
            <tr v-for="project in data.projects" :key="project.id">
              <td><NuxtLink :to="`/admin/projects/${project.id}`" class="adm-link">{{ project.name }}</NuxtLink></td>
              <td>{{ project.type }}</td>
              <td><AdminPill :tone="project.status === 'live' ? 'ok' : project.status === 'suspended' || project.status === 'attention' ? 'danger' : 'info'" :label="project.status" /></td>
              <td class="num">{{ adminBytes(project.bytes) }}</td>
              <td class="nowrap">{{ adminAgo(project.updatedAt) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="adm-muted">No project.</p>
    </section>

    <section class="adm-card">
      <div class="adm-card-head"><h3>CLI tokens ({{ data.tokens.length }})</h3></div>
      <div v-if="data.tokens.length" class="adm-scroll">
        <table class="adm-table">
          <thead><tr><th>Name</th><th>Prefix</th><th>Shell access</th><th>Last used</th><th>Created</th><th /></tr></thead>
          <tbody>
            <tr v-for="token in data.tokens" :key="token.id">
              <td>{{ token.name }}</td>
              <td class="adm-mono">{{ token.prefix }}…</td>
              <td><AdminPill :tone="token.allowShell ? 'warn' : 'muted'" :label="token.allowShell ? 'Yes' : 'No'" /></td>
              <td class="nowrap">{{ adminAgo(token.lastUsedAt) }}</td>
              <td class="nowrap">{{ adminDate(token.createdAt) }}</td>
              <td class="actions"><button type="button" class="btn btn-small btn-ghost-danger" @click="revokeToken(token.id)">Revoke</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="adm-muted">No token.</p>
    </section>

    <section v-if="data.deployments.length" class="adm-card">
      <div class="adm-card-head"><h3>Recent deployments</h3></div>
      <div class="adm-scroll">
        <table class="adm-table">
          <tbody>
            <tr v-for="deployment in data.deployments" :key="deployment.id">
              <td><NuxtLink :to="`/admin/deployments/${deployment.id}`" class="adm-link">{{ deployment.name }}</NuxtLink></td>
              <td><AdminPill :tone="deployment.status === 'deployed' ? 'ok' : deployment.status === 'failed' ? 'danger' : 'info'" :label="deployment.status" /></td>
              <td class="nowrap">{{ adminAgo(deployment.createdAt) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="adm-card">
      <div class="adm-card-head">
        <h3>Administration history</h3>
        <NuxtLink :to="`/admin/audit?targetType=user&targetId=${id}`" class="adm-muted">Open in the audit log</NuxtLink>
      </div>
      <p v-if="!data.history.length" class="adm-muted">Nothing recorded for this account.</p>
      <ul v-else class="history">
        <li v-for="entry in data.history" :key="entry.id">
          <span class="adm-mono">{{ entry.action }}</span>
          <span class="adm-muted">{{ entry.actor.split(' <')[0] }} · {{ adminDate(entry.at) }}</span>
        </li>
      </ul>
    </section>

    <ConfirmDialog
      :open="action !== null"
      :title="dialog?.title ?? ''"
      :message="dialog?.message"
      :confirm-label="dialog?.confirm"
      :danger="dialog?.danger"
      :reason-label="dialog?.reason"
      :confirm-word="dialog?.word"
      :busy="busy"
      @cancel="action = null"
      @confirm="confirmAction"
    >
      <label v-if="action === 'delete' && data.user" class="adm-check">
        <input v-model="deleteClerk" type="checkbox">
        <span>Also delete the account in Clerk (the person can no longer sign in)</span>
      </label>
    </ConfirmDialog>
  </div>

  <div v-else-if="error" class="adm-banner danger" role="alert">{{ errorText(error, 'This account does not exist.') }}</div>
</template>

<style scoped>
.back {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  width: fit-content;
}

.who {
  display: flex;
  gap: 14px;
  align-items: flex-start;
}

.avatar {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 50%;
  overflow: hidden;
  background: #17171c;
  border: 1px solid var(--border-strong);
  color: var(--muted);
}

.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.history {
  list-style: none;
  margin: 0;
  padding: 0;
}

.history li {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 0;
  border-bottom: 1px solid var(--border);
  font-size: 13px;
}

.history li:last-child {
  border-bottom: 0;
}
</style>
