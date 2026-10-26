<script setup lang="ts">
useHead({ title: 'System · Administration · Deplay' })

const { data, refresh, pending, error } = await useFetch<any>('/api/admin/system', { key: 'admin-system' })
const { run, busy } = useAdminAction()

let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => refresh(), 15_000) })
onBeforeUnmount(() => { if (timer) clearInterval(timer) })

const check = ref<{ ok: boolean, messages: string[], milliseconds: number } | null>(null)
async function dbCheck() {
  const result = await run<{ ok: boolean, messages: string[], milliseconds: number }>('/api/admin/system/db-check')
  if (result) check.value = result
}

const unitTone = (state: string) => (state === 'active' ? 'ok' : state === 'unknown' ? 'muted' : 'danger')
const unitLabels: Record<string, string> = { 'deplay-worker': 'Build worker', 'deplay-shell': 'Shell server', 'deplay-egress': 'Outbound firewall', 'deplay-backup.timer': 'Nightly backup' }
const tone = (percent: number) => (percent >= 90 ? 'danger' : percent >= 80 ? 'warn' : '')
const memoryPercent = computed(() => (data.value ? adminPercent(data.value.host.memoryTotal - data.value.host.memoryFree, data.value.host.memoryTotal) : 0))
const backupAge = computed(() => (data.value?.backup ? (Date.now() - new Date(data.value.backup.at).getTime()) / 3_600_000 : null))
</script>

<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h2>System</h2>
        <p class="adm-sub">The machine, the processes and the database.</p>
      </div>
      <div class="adm-actions"><button type="button" class="btn btn-small" :disabled="pending" @click="refresh()"><AppIcon name="refresh" :size="13" /> Refresh</button></div>
    </header>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <template v-if="data">
      <section class="adm-grid-2">
        <div class="adm-card">
          <h3>Machine</h3>
          <dl class="adm-kv">
            <div><dt>Host</dt><dd>{{ data.host.hostname }}</dd></div>
            <div><dt>System</dt><dd>{{ data.host.platform }}</dd></div>
            <div><dt>Up for</dt><dd>{{ adminUptime(data.host.uptimeSeconds) }}</dd></div>
            <div><dt>Load (1, 5, 15 min)</dt><dd>{{ data.host.load.join(' · ') }} on {{ data.host.cpus }} CPU</dd></div>
            <div><dt>Memory</dt><dd>{{ adminBytes(data.host.memoryTotal - data.host.memoryFree) }} of {{ adminBytes(data.host.memoryTotal) }}</dd></div>
            <div><dt>Podman</dt><dd>{{ data.podman.available ? data.podman.version : 'not reachable' }}</dd></div>
          </dl>
          <div class="adm-bar" :class="tone(memoryPercent)" style="margin-top: 10px"><i :style="{ width: `${memoryPercent}%` }" /></div>
        </div>

        <div class="adm-card">
          <h3>Application</h3>
          <dl class="adm-kv">
            <div><dt>Version</dt><dd class="adm-mono">{{ data.version ?? 'unknown' }}</dd></div>
            <div><dt>Node.js</dt><dd>{{ data.host.node }}</dd></div>
            <div><dt>App up for</dt><dd>{{ adminUptime(data.host.appUptimeSeconds) }}</dd></div>
            <div><dt>App memory</dt><dd>{{ adminBytes(data.host.appMemory) }}</dd></div>
            <div><dt>nginx</dt><dd><AdminPill :tone="data.nginx ? 'ok' : 'warn'" :label="data.nginx ? 'Answering' : 'No answer on :80'" /></dd></div>
          </dl>
        </div>
      </section>

      <section class="adm-card">
        <h3>Processes</h3>
        <dl class="adm-kv">
          <div>
            <dt>Build worker</dt>
            <dd><AdminPill :tone="data.worker.alive ? 'ok' : 'danger'" :label="data.worker.alive ? 'Reporting' : 'Silent'" /> {{ data.worker.startedAt ? `since ${adminAgo(data.worker.startedAt)}` : '' }} · {{ data.worker.activeBuilds }} build(s)</dd>
          </div>
          <div>
            <dt>Shell server</dt>
            <dd><AdminPill :tone="data.shell.alive ? 'ok' : 'danger'" :label="data.shell.alive ? 'Reporting' : 'Silent'" /> {{ data.shell.startedAt ? `since ${adminAgo(data.shell.startedAt)}` : '' }} · {{ data.shell.sessions }} session(s)</dd>
          </div>
          <div v-for="(state, unit) in data.units" :key="unit">
            <dt>{{ unitLabels[String(unit)] ?? unit }} <span class="adm-muted adm-mono">({{ unit }})</span></dt>
            <dd><AdminPill :tone="unitTone(state)" :label="state" /></dd>
          </div>
        </dl>
      </section>

      <section class="adm-card">
        <h3>Disks</h3>
        <ul class="disks">
          <li v-for="disk in data.disks" :key="disk.mount">
            <div class="line"><span class="adm-mono">{{ disk.mount }}</span><span>{{ adminBytes(disk.usedBytes) }} of {{ adminBytes(disk.totalBytes) }} ({{ disk.percent }}%)</span></div>
            <div class="adm-bar" :class="tone(disk.percent)"><i :style="{ width: `${disk.percent}%` }" /></div>
          </li>
        </ul>
      </section>

      <div class="adm-grid-2">
        <section class="adm-card">
          <div class="adm-card-head">
            <h3>Database</h3>
            <button type="button" class="btn btn-small" :disabled="busy" @click="dbCheck">Check integrity</button>
          </div>
          <dl class="adm-kv">
            <div><dt>File</dt><dd class="adm-mono">{{ data.database.path ?? '—' }}</dd></div>
            <div><dt>Size</dt><dd>{{ adminBytes(data.database.bytes) }}</dd></div>
            <div><dt>Permissions</dt><dd><AdminPill :tone="data.database.mode === '600' ? 'ok' : data.database.mode ? 'danger' : 'muted'" :label="data.database.mode ?? '—'" /></dd></div>
            <div><dt>Rows</dt><dd class="adm-mono">{{ data.database.rows.projects }} projects · {{ data.database.rows.deployments }} deployments · {{ data.database.rows.audit }} audit</dd></div>
          </dl>
          <div v-if="check" class="adm-banner" :class="check.ok ? 'ok' : 'danger'" style="margin-top: 12px" role="status">
            <AppIcon :name="check.ok ? 'checkCircle' : 'alert'" :size="15" />
            <span>{{ check.ok ? `Integrity check passed in ${check.milliseconds} ms.` : `Problems found: ${check.messages.join(' · ')}` }}</span>
          </div>
        </section>

        <section class="adm-card">
          <h3>Backups</h3>
          <dl v-if="data.backup" class="adm-kv">
            <div><dt>Last backup</dt><dd><AdminPill :tone="backupAge !== null && backupAge <= 36 ? 'ok' : 'danger'" :label="adminAgo(data.backup.at)" /></dd></div>
            <div><dt>Name</dt><dd class="adm-mono">{{ data.backup.name }}</dd></div>
            <div><dt>Size</dt><dd>{{ adminBytes(data.backup.kilobytes * 1024) }}</dd></div>
            <div><dt>Kept</dt><dd>{{ data.backup.count }}</dd></div>
          </dl>
          <p v-else class="adm-muted">No report yet. The nightly job writes one after each backup (deploy/backup.sh).</p>
          <p class="adm-muted" style="font-size: 12px; margin-top: 10px">Backups stay on this server. Copy them elsewhere, encrypted (SECURITY.md).</p>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.disks {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.line {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 4px;
  font-size: 13px;
}
</style>
