<script setup lang="ts">
const route = useRoute()
const id = String(route.params.id)
useHead({ title: 'Project · Administration · Deplay' })

const { data, refresh, error } = await useFetch<any>(`/api/admin/projects/${id}`, { key: `admin-project:${id}` })
const { run, busy } = useAdminAction()

type Action = 'suspend' | 'unsuspend' | 'redeploy' | 'restart' | 'transfer' | 'delete' | 'close-shell' | null
const action = ref<Action>(null)
const target = ref('')

async function confirmAction(payload: { reason: string, confirm: string }) {
  const project = data.value.project
  let result: unknown = null
  switch (action.value) {
    case 'suspend': result = await run(`/api/admin/projects/${id}/suspend`, { body: { reason: payload.reason }, success: 'Project suspended.' }); break
    case 'unsuspend': result = await run(`/api/admin/projects/${id}/unsuspend`, { success: 'Suspension lifted. The worker puts it back online.' }); break
    case 'redeploy': result = await run(`/api/admin/projects/${id}/redeploy`, { success: 'Deployment queued.' }); break
    case 'restart': result = await run(`/api/admin/projects/${id}/restart`, { success: 'Container restarted.' }); break
    case 'close-shell': result = await run('/api/admin/shells/kill', { body: { projectId: id }, success: 'Shell closed.' }); break
    case 'transfer': result = await run(`/api/admin/projects/${id}/transfer`, { body: { ownerId: target.value.trim(), confirm: payload.confirm }, success: 'Project transferred.' }); break
    case 'delete':
      result = await run(`/api/admin/projects/${id}`, { method: 'DELETE', body: { confirm: payload.confirm }, success: `${project.name} deleted.` })
      if (result) { action.value = null; await navigateTo('/admin/projects'); return }
      break
  }
  action.value = null
  if (result) await refresh()
}

const dialog = computed(() => {
  const name = data.value?.project.name ?? ''
  const labels: Record<string, { title: string, message: string, confirm: string, danger?: boolean, reason?: string, word?: string }> = {
    suspend: { title: `Suspend ${name}`, message: 'The site or service goes offline, its shell and public links close, new deployments are refused. Files are kept.', confirm: 'Suspend', danger: true, reason: 'Reason (shown to the owner)' },
    unsuspend: { title: `Lift the suspension of ${name}`, message: 'The worker puts the project back online from its last deployment.', confirm: 'Lift suspension' },
    redeploy: { title: `Rebuild ${name}`, message: 'A new deployment is queued. A private repository cannot be rebuilt from here (the owner’s GitHub token is not used).', confirm: 'Queue a build' },
    restart: { title: `Restart ${name}`, message: 'The container is restarted without rebuilding.', confirm: 'Restart' },
    'close-shell': { title: 'Close the open shell', message: 'The session and its public links are closed.', confirm: 'Close shell', danger: true },
    transfer: { title: `Transfer ${name}`, message: 'The project, its buckets’ links and its storage move to the other account. Limits of the new owner are not checked.', confirm: 'Transfer', danger: true, word: name },
    delete: { title: `Delete ${name}`, message: 'The project, its deployments, files, workspace and links are deleted for good.', confirm: 'Delete project', danger: true, word: name },
  }
  return action.value ? labels[action.value] : null
})

const project = computed(() => data.value?.project)
const isSuspended = computed(() => project.value?.status === 'suspended' && project.value?.suspendedAt)
const deployable = computed(() => project.value && project.value.type !== 'shell' && project.value.type !== 'bucket')
const siteUrl = computed(() => (project.value?.url?.startsWith('https://') ? project.value.url : ''))

// Équipe : l'administration peut attribuer un compte (par e-mail) ou retirer un membre
interface TeamMember { userId: string, name: string, email: string, role: 'viewer' | 'developer', createdAt: string }
const { data: team, refresh: refreshTeam } = await useFetch<{ members: TeamMember[], invites: { id: string, role: string, expiresAt: string }[] }>(`/api/admin/projects/${id}/team`, { key: `admin-project-team:${id}` })
const memberEmail = ref('')
const memberRole = ref<'viewer' | 'developer'>('developer')

async function addMember() {
  const result = await run(`/api/admin/projects/${id}/team/members`, { body: { email: memberEmail.value, role: memberRole.value }, success: 'Member added.' })
  if (result) { memberEmail.value = ''; await refreshTeam(); await refresh() }
}

async function removeMember(member: TeamMember) {
  if (await run(`/api/admin/projects/${id}/team/members/${member.userId}`, { method: 'DELETE', success: `${member.name} removed.` })) { await refreshTeam(); await refresh() }
}

async function cancelDeployment(deploymentId: string) {
  if (await run(`/api/admin/deployments/${deploymentId}/cancel`, { success: 'Deployment cancelled.' })) await refresh()
}
</script>

<template>
  <div v-if="data && project" class="adm-page">
    <NuxtLink to="/admin/projects" class="adm-muted back"><AppIcon name="arrowLeft" :size="13" /> Projects</NuxtLink>

    <header class="adm-head">
      <div>
        <h2>{{ project.name }}</h2>
        <p class="adm-sub">{{ project.type }} · <span class="adm-mono">{{ project.id }}</span></p>
        <p class="adm-actions" style="margin-top: 6px; gap: 4px">
          <AdminPill :tone="project.status === 'live' ? 'ok' : project.status === 'building' ? 'info' : 'danger'" :label="project.status" />
          <AdminPill v-if="data.container" :tone="data.container.state === 'running' ? 'ok' : 'warn'" :label="`container ${data.container.state}`" />
        </p>
      </div>
      <div class="adm-actions">
        <a v-if="siteUrl" :href="siteUrl" target="_blank" rel="noopener" class="btn btn-small"><AppIcon name="externalLink" :size="13" /> Open</a>
        <button v-if="!isSuspended" type="button" class="btn btn-small btn-ghost-danger" @click="action = 'suspend'">Suspend</button>
        <button v-else-if="project.suspendedBy !== 'account'" type="button" class="btn btn-small btn-primary" @click="action = 'unsuspend'">Lift suspension</button>
        <button v-if="deployable" type="button" class="btn btn-small" :disabled="Boolean(isSuspended)" @click="action = 'redeploy'">Rebuild</button>
        <button v-if="project.type === 'webservice'" type="button" class="btn btn-small" :disabled="Boolean(isSuspended)" @click="action = 'restart'">Restart</button>
        <button type="button" class="btn btn-small" @click="target = ''; action = 'transfer'">Transfer…</button>
        <button type="button" class="btn btn-small btn-ghost-danger" @click="action = 'delete'">Delete…</button>
      </div>
    </header>

    <div v-if="isSuspended" class="adm-banner danger" role="status">
      <AppIcon name="lock" :size="15" />
      <span>Suspended {{ adminAgo(project.suspendedAt) }} ({{ project.suspendedBy === 'account' ? 'with the whole account' : 'on its own' }}): {{ project.suspendedReason || 'no reason given' }}</span>
    </div>
    <div v-if="data.session" class="adm-banner info" role="status">
      <AppIcon name="terminal" :size="15" />
      <span style="flex: 1">A shell is open since {{ adminAgo(data.session.startedAt) }} ({{ data.session.tabs }} tab(s), {{ data.session.links.length }} public link(s)).</span>
      <button type="button" class="btn btn-small btn-ghost-danger" @click="action = 'close-shell'">Close it</button>
    </div>

    <div class="adm-grid-2">
      <section class="adm-card">
        <h3>Owner and storage</h3>
        <dl class="adm-kv">
          <div>
            <dt>Owner</dt>
            <dd>
              <NuxtLink v-if="data.ownerId" :to="`/admin/users/${data.ownerId}`" class="adm-link">{{ data.owner?.name ?? 'Unknown account' }}</NuxtLink>
              <span v-else class="adm-muted">None</span>
              <br><span class="adm-muted">{{ data.owner?.email || data.ownerId }}</span>
            </dd>
          </div>
          <div><dt>Created</dt><dd>{{ adminDate(project.createdAt) }}</dd></div>
          <div><dt>Sources</dt><dd>{{ adminBytes(project.sourceBytes) }} · {{ project.fileCount }} file(s)</dd></div>
          <div><dt>Published output</dt><dd>{{ adminBytes(project.outputBytes) }}</dd></div>
          <div v-if="data.workspaceBytes !== null"><dt>Shell workspace</dt><dd>{{ adminBytes(data.workspaceBytes) }}</dd></div>
          <div v-if="project.type === 'bucket'"><dt>Public links</dt><dd>{{ data.shares }}</dd></div>
        </dl>
      </section>

      <section class="adm-card">
        <h3>Configuration</h3>
        <dl class="adm-kv">
          <div><dt>Source</dt><dd>{{ project.source === 'git' ? `${project.repository} (${project.branch})` : 'Uploaded files' }}</dd></div>
          <div v-if="deployable"><dt>Preset</dt><dd>{{ project.preset }}</dd></div>
          <div v-if="deployable"><dt>Root directory</dt><dd class="adm-mono">{{ project.rootDirectory }}</dd></div>
          <div v-if="deployable"><dt>Install command</dt><dd class="adm-mono">{{ project.installCommand || '—' }}</dd></div>
          <div v-if="deployable"><dt>Build command</dt><dd class="adm-mono">{{ project.buildCommand || '—' }}</dd></div>
          <div v-if="project.type === 'website'"><dt>Output directory</dt><dd class="adm-mono">{{ project.outputDirectory }}</dd></div>
          <div v-if="project.type === 'webservice'"><dt>Start command</dt><dd class="adm-mono">{{ project.startCommand }}</dd></div>
          <div v-if="project.type !== 'website' && project.type !== 'bucket'"><dt>Runtime</dt><dd>{{ project.runtime }}{{ project.port ? ` · port ${project.port}` : '' }}</dd></div>
          <div>
            <dt>Environment variables</dt>
            <dd><span v-if="!data.envKeys.length" class="adm-muted">None</span><span v-else class="adm-mono">{{ data.envKeys.join(', ') }}</span><br><span class="adm-muted">Names only: values are never shown.</span></dd>
          </div>
        </dl>
      </section>
    </div>

    <section class="adm-card">
      <div class="adm-card-head"><h3>Team</h3><span class="adm-muted">{{ team?.invites.length ? `${team.invites.length} pending invitation${team.invites.length === 1 ? '' : 's'}` : '' }}</span></div>
      <div v-if="team?.members.length" class="adm-scroll">
        <table class="adm-table">
          <thead><tr><th>Member</th><th>E-mail</th><th>Role</th><th>Since</th><th /></tr></thead>
          <tbody>
            <tr v-for="member in team.members" :key="member.userId">
              <td><NuxtLink :to="`/admin/users/${member.userId}`" class="adm-link">{{ member.name }}</NuxtLink></td>
              <td>{{ member.email }}</td>
              <td><AdminPill :tone="member.role === 'developer' ? 'info' : 'muted'" :label="member.role" /></td>
              <td class="nowrap">{{ adminAgo(member.createdAt) }}</td>
              <td class="actions"><button type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="removeMember(member)">Remove</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="adm-muted">Only the owner works on this project.</p>
      <form class="adm-toolbar" @submit.prevent="addMember">
        <input v-model="memberEmail" type="email" class="adm-input grow" placeholder="E-mail of an existing account" aria-label="E-mail of the account to add">
        <select v-model="memberRole" class="adm-select" aria-label="Role"><option value="developer">Developer</option><option value="viewer">Viewer</option></select>
        <button type="submit" class="btn btn-small" :disabled="busy || !memberEmail.trim()">Add</button>
      </form>
    </section>

    <section v-if="deployable" class="adm-card">
      <div class="adm-card-head"><h3>Deployments</h3><NuxtLink :to="`/admin/deployments?project=${id}`" class="adm-muted">All</NuxtLink></div>
      <div v-if="data.deployments.length" class="adm-scroll">
        <table class="adm-table">
          <thead><tr><th>Deployment</th><th>Status</th><th>Branch</th><th>Duration</th><th>When</th><th /></tr></thead>
          <tbody>
            <tr v-for="deployment in data.deployments" :key="deployment.id">
              <td><NuxtLink :to="`/admin/deployments/${deployment.id}`" class="adm-link adm-mono">{{ shortId(deployment.id) }}</NuxtLink></td>
              <td><AdminPill :tone="deployment.status === 'deployed' ? 'ok' : deployment.status === 'failed' ? 'danger' : 'info'" :label="deployment.queued ? 'queued' : deployment.status" /></td>
              <td>{{ deployment.branch || '—' }}</td>
              <td>{{ deployment.duration && deployment.duration !== '—' ? deployment.duration : '' }}</td>
              <td class="nowrap">{{ adminAgo(deployment.createdAt) }}</td>
              <td class="actions"><button v-if="deployment.status === 'building'" type="button" class="btn btn-small btn-ghost-danger" @click="cancelDeployment(deployment.id)">Cancel</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="adm-muted">No deployment yet.</p>
    </section>

    <section class="adm-card">
      <div class="adm-card-head"><h3>Administration history</h3><NuxtLink :to="`/admin/audit?targetType=project&targetId=${id}`" class="adm-muted">Open in the audit log</NuxtLink></div>
      <p v-if="!data.history.length" class="adm-muted">Nothing recorded for this project.</p>
      <ul v-else class="history">
        <li v-for="entry in data.history" :key="entry.id"><span class="adm-mono">{{ entry.action }}</span><span class="adm-muted">{{ entry.actor.split(' <')[0] }} · {{ adminDate(entry.at) }}</span></li>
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
      <div v-if="action === 'transfer'" class="adm-field">
        <label for="target">Identifier of the new owner (user_…)</label>
        <input id="target" v-model="target" class="adm-input" placeholder="user_…" autocomplete="off" spellcheck="false">
        <span class="hint">Find it on the user’s page in Users.</span>
      </div>
    </ConfirmDialog>
  </div>

  <div v-else-if="error" class="adm-banner danger" role="alert">{{ errorText(error, 'This project does not exist.') }}</div>
</template>

<style scoped>
.back {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  width: fit-content;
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
