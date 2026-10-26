<script setup lang="ts">
useHead({ title: 'Overview · Administration · Deplay' })

const { data, refresh, error } = await useFetch<any>('/api/admin/overview', { key: 'admin-overview' })

// Les chiffres bougent (builds, shells) : relecture toutes les 15 secondes tant que la page est ouverte
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => refresh(), 15_000) })
onBeforeUnmount(() => { if (timer) clearInterval(timer) })

const diskTone = computed(() => {
  const value = data.value?.storage.disk?.percent ?? 0
  return value >= 90 ? 'danger' : value >= 80 ? 'warn' : ''
})
</script>

<template>
  <div v-if="data" class="adm-page">
    <div v-if="data.alerts.length" class="adm-page" style="gap: 8px">
      <component
        :is="alert.to ? 'NuxtLink' : 'div'"
        v-for="alert in data.alerts"
        :key="alert.text"
        :to="alert.to"
        class="adm-banner"
        :class="alert.level"
        role="status"
      >
        <AppIcon :name="alert.level === 'info' ? 'info' : 'alert'" :size="15" />
        <span>{{ alert.text }}</span>
      </component>
    </div>
    <div v-else class="adm-banner ok" role="status">
      <AppIcon name="checkCircle" :size="15" />
      <span>Nothing needs attention.</span>
    </div>

    <section class="adm-grid" aria-label="Key figures">
      <NuxtLink to="/admin/users" class="adm-card adm-kpi">
        <span class="label">Accounts</span>
        <span class="v">{{ data.users.total ?? '—' }}</span>
        <span class="s">{{ data.users.withProjects }} with projects · {{ data.users.suspended }} suspended</span>
      </NuxtLink>
      <NuxtLink to="/admin/projects" class="adm-card adm-kpi">
        <span class="label">Projects</span>
        <span class="v">{{ data.projects.total }}</span>
        <span class="s">{{ data.projects.websites }} sites · {{ data.projects.services }} services · {{ data.projects.shells }} shells · {{ data.projects.buckets }} buckets</span>
      </NuxtLink>
      <NuxtLink to="/admin/projects?status=attention" class="adm-card adm-kpi">
        <span class="label">Need attention</span>
        <span class="v">{{ data.projects.attention }}</span>
        <span class="s">{{ data.projects.live }} live · {{ data.projects.suspended }} suspended</span>
      </NuxtLink>
      <NuxtLink to="/admin/deployments" class="adm-card adm-kpi">
        <span class="label">Deployments (24 h)</span>
        <span class="v">{{ data.deployments.deployed24h }}<small class="adm-muted"> ok</small></span>
        <span class="s">{{ data.deployments.failed24h }} failed · {{ data.deployments.building }} building · {{ data.deployments.queued }} queued</span>
      </NuxtLink>
      <NuxtLink to="/admin/shells" class="adm-card adm-kpi">
        <span class="label">Open shells</span>
        <span class="v">{{ data.runtime.shell.sessions }}<small class="adm-muted"> / {{ data.runtime.shell.maxSessions ?? '—' }}</small></span>
        <span class="s">{{ data.runtime.shell.links }} public link(s)</span>
      </NuxtLink>
      <NuxtLink to="/admin/storage" class="adm-card adm-kpi">
        <span class="label">Stored</span>
        <span class="v">{{ adminBytes(data.storage.bytes) }}</span>
        <span class="s">{{ data.storage.files }} files in projects</span>
        <span v-if="data.storage.disk" class="adm-bar" :class="diskTone" style="margin-top: 6px"><i :style="{ width: `${data.storage.disk.percent}%` }" /></span>
        <span v-if="data.storage.disk" class="s">Disk {{ data.storage.disk.percent }}% of {{ adminBytes(data.storage.disk.totalBytes) }}</span>
      </NuxtLink>
    </section>

    <div class="adm-grid-2">
      <section class="adm-card">
        <div class="adm-card-head">
          <h3>Processes</h3>
          <NuxtLink to="/admin/system" class="adm-muted">System</NuxtLink>
        </div>
        <dl class="adm-kv">
          <div>
            <dt>Build worker</dt>
            <dd><AdminPill :tone="data.runtime.worker.alive ? 'ok' : 'danger'" :label="data.runtime.worker.alive ? 'Running' : 'Not reporting'" /> {{ data.runtime.worker.activeBuilds }} / {{ data.runtime.worker.maxBuilds ?? '—' }} builds</dd>
          </div>
          <div>
            <dt>Shell server</dt>
            <dd><AdminPill :tone="data.runtime.shell.alive ? 'ok' : 'danger'" :label="data.runtime.shell.alive ? 'Running' : 'Not reporting'" /> {{ data.runtime.shell.sessions }} session(s)</dd>
          </div>
          <div>
            <dt>CLI tokens</dt>
            <dd>{{ data.security.tokens }}</dd>
          </div>
          <div>
            <dt>Public file links</dt>
            <dd>{{ data.security.shares }}</dd>
          </div>
        </dl>
      </section>

      <section class="adm-card">
        <div class="adm-card-head">
          <h3>Newest accounts</h3>
          <NuxtLink to="/admin/users" class="adm-muted">All users</NuxtLink>
        </div>
        <p v-if="!data.users.recent.length" class="adm-muted">No account to show.</p>
        <ul v-else class="list">
          <li v-for="user in data.users.recent" :key="user.id">
            <NuxtLink :to="`/admin/users/${user.id}`" class="adm-link">{{ user.name }}</NuxtLink>
            <span class="adm-muted">{{ user.email }} · {{ adminAgo(user.createdAt) }}</span>
          </li>
        </ul>
      </section>
    </div>

    <section class="adm-card">
      <div class="adm-card-head">
        <h3>Latest administration actions</h3>
        <NuxtLink to="/admin/audit" class="adm-muted">{{ data.security.audit }} in the log</NuxtLink>
      </div>
      <p v-if="!data.recentAudit.length" class="adm-muted">Nothing recorded yet.</p>
      <ul v-else class="list">
        <li v-for="entry in data.recentAudit" :key="entry.id">
          <span><span class="adm-mono">{{ entry.action }}</span> · {{ entry.target || entry.targetId || '—' }}</span>
          <span class="adm-muted">{{ entry.actor.split(' <')[0] }} · {{ adminAgo(entry.at) }}</span>
        </li>
      </ul>
    </section>
  </div>

  <div v-else-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>
</template>

<style scoped>
.list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.list li {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 0;
  border-bottom: 1px solid var(--border);
  font-size: 13px;
}

.list li:last-child {
  border-bottom: 0;
}

.list li > span:last-child {
  text-align: right;
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
