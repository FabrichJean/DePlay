<script setup lang="ts">
useHead({ title: 'Settings · Administration · Deplay' })

const { data, refresh, error } = await useFetch<any>('/api/admin/settings', { key: 'admin-settings' })
const { run, busy } = useAdminAction()

const announcement = reactive({ enabled: false, level: 'info', text: '' })
const controls = reactive({ buildsPaused: false, shellsPaused: false, uploadsPaused: false, message: '' })
watch(data, (value) => {
  if (!value) return
  Object.assign(announcement, value.announcement)
  Object.assign(controls, value.controls)
}, { immediate: true })

async function saveAnnouncement() {
  if (await run('/api/admin/settings', { method: 'PUT', body: { announcement: { ...announcement } }, success: announcement.enabled ? 'The announcement is live.' : 'The announcement is hidden.' })) await refresh()
}

const confirmPause = ref(false)
const anyPause = computed(() => controls.buildsPaused || controls.shellsPaused || controls.uploadsPaused)
async function saveControls() {
  if (await run('/api/admin/settings', { method: 'PUT', body: { controls: { ...controls } }, success: anyPause.value ? 'Maintenance mode applied.' : 'Everything is running again.' })) await refresh()
  confirmPause.value = false
}
function requestControls() {
  // Mettre la plateforme en pause touche tous les utilisateurs : on demande confirmation
  if (anyPause.value) confirmPause.value = true
  else saveControls()
}

const limitRows = computed(() => (data.value ? [
  ['Storage per account', `${data.value.limits.storageQuotaMb} MB`],
  ['Builds at once (server)', data.value.limits.maxConcurrentBuilds],
  ['Builds at once per account', data.value.limits.maxBuildsPerUser],
  ['Web services per account', data.value.limits.maxWebServicesPerUser],
  ['Shell projects per account', data.value.limits.maxShellProjectsPerUser],
  ['Buckets per account', data.value.limits.maxBucketsPerUser],
  ['Largest bucket file', `${data.value.limits.maxBucketFileMb} MB`],
  ['Files per bucket', data.value.limits.maxBucketFiles],
  ['Web service memory / CPU', `${data.value.limits.webServiceMemory} / ${data.value.limits.webServiceCpus}`],
  ['Docker image size', `${data.value.limits.dockerImageMaxMb} MB`],
  ['Docker files written outside /data', `${data.value.limits.dockerWritableMaxMb} MB`],
] : []))
</script>

<template>
  <div v-if="data" class="adm-page">
    <header class="adm-head">
      <div>
        <h2>Settings</h2>
        <p class="adm-sub">Announcements, maintenance and the platform limits.</p>
      </div>
    </header>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <section class="adm-card">
      <h3>Announcement</h3>
      <p class="adm-muted" style="font-size: 12.5px; margin-bottom: 12px">A banner shown at the top of every page for signed-in users.</p>
      <form class="adm-page" style="gap: 12px" @submit.prevent="saveAnnouncement">
        <label class="adm-check"><input v-model="announcement.enabled" type="checkbox"><span>Show the announcement</span></label>
        <div class="adm-form-grid">
          <div class="adm-field"><label for="level">Style</label><select id="level" v-model="announcement.level" class="adm-select"><option value="info">Information</option><option value="warning">Warning</option><option value="danger">Incident</option></select></div>
        </div>
        <div class="adm-field"><label for="text">Text (400 characters at most)</label><textarea id="text" v-model="announcement.text" class="adm-textarea" rows="2" maxlength="400" /></div>
        <div v-if="announcement.text" class="adm-banner" :class="announcement.level" aria-label="Preview"><AppIcon :name="announcement.level === 'info' ? 'info' : 'alert'" :size="15" /><span>{{ announcement.text }}</span></div>
        <div><button type="submit" class="btn btn-primary btn-small" :disabled="busy">Save</button></div>
      </form>
    </section>

    <section class="adm-card">
      <h3>Maintenance</h3>
      <p class="adm-muted" style="font-size: 12.5px; margin-bottom: 12px">Pausing refuses new actions (running ones finish). Existing sites and services keep running.</p>
      <form class="adm-page" style="gap: 12px" @submit.prevent="requestControls">
        <label class="adm-check"><input v-model="controls.buildsPaused" type="checkbox"><span>Pause deployments<br><span class="adm-muted">No new build starts; queued ones wait. Creating or rebuilding a project is refused.</span></span></label>
        <label class="adm-check"><input v-model="controls.shellsPaused" type="checkbox"><span>Pause shells<br><span class="adm-muted">Nobody can open a new terminal. Open sessions are not closed.</span></span></label>
        <label class="adm-check"><input v-model="controls.uploadsPaused" type="checkbox"><span>Pause uploads<br><span class="adm-muted">Bucket writes and project uploads are refused.</span></span></label>
        <div class="adm-field"><label for="msg">Message shown when an action is refused (optional)</label><input id="msg" v-model="controls.message" class="adm-input" maxlength="300" placeholder="Maintenance until 18:00 UTC."></div>
        <div><button type="submit" class="btn btn-small" :class="anyPause ? 'btn-danger' : 'btn-primary'" :disabled="busy">{{ anyPause ? 'Apply maintenance mode' : 'Save' }}</button></div>
      </form>
    </section>

    <section class="adm-card">
      <h3>Platform limits</h3>
      <p class="adm-muted" style="font-size: 12.5px; margin-bottom: 12px">Set in <span class="adm-mono">config/limits.json</span> (deployed with the code). An individual account can be given other values on its page in Users ({{ data.accountsWithOverrides }} account(s) have a custom setting).</p>
      <dl class="adm-kv"><div v-for="row in limitRows" :key="row[0]"><dt>{{ row[0] }}</dt><dd>{{ row[1] }}</dd></div></dl>
    </section>

    <section class="adm-card">
      <h3>Administrators</h3>
      <p class="adm-muted" style="font-size: 12.5px; margin-bottom: 12px">Defined in the server’s <span class="adm-mono">.env</span> (<span class="adm-mono">DEPLAY_ADMIN_IDS</span>, <span class="adm-mono">DEPLAY_ADMIN_EMAILS</span>), never from this interface: nobody can grant themselves this access from the application. Restart the app after a change.</p>
      <ul class="admins">
        <li v-for="item in data.admins.ids" :key="item.id"><span>{{ item.user?.name ?? 'Unknown account' }} <span class="adm-muted">{{ item.user?.email }}</span></span><span class="adm-actions"><AdminPill v-if="item.user" :tone="item.user.twoFactor ? 'ok' : 'warn'" :label="item.user.twoFactor ? '2FA on' : 'No 2FA'" /><span class="adm-mono adm-muted">{{ item.id }}</span></span></li>
        <li v-for="email in data.admins.emails" :key="email"><span>{{ email }}</span><span class="adm-muted">by e-mail address (verified in Clerk)</span></li>
        <li v-if="!data.admins.ids.length && !data.admins.emails.length" class="adm-muted">None configured.</li>
      </ul>
      <p class="adm-muted" style="font-size: 12px; margin-top: 10px">You are signed in as <span class="adm-mono">{{ data.admins.you }}</span>.</p>
    </section>

    <ConfirmDialog :open="confirmPause" title="Apply maintenance mode" message="Users will see the pause and be refused the paused actions until you turn it off here." confirm-label="Apply" danger :busy="busy" @cancel="confirmPause = false" @confirm="saveControls" />
  </div>
</template>

<style scoped>
.admins {
  list-style: none;
  margin: 0;
  padding: 0;
}

.admins li {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 0;
  border-bottom: 1px solid var(--border);
  font-size: 13px;
  flex-wrap: wrap;
}

.admins li:last-child {
  border-bottom: 0;
}
</style>
