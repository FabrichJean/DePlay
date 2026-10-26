<script setup lang="ts">
const route = useRoute()
const id = String(route.params.id)
useHead({ title: 'Deployment · Administration · Deplay' })

const { data, refresh, error } = await useFetch<any>(`/api/admin/deployments/${id}`, { key: `admin-deployment:${id}` })
const { run, busy } = useAdminAction()

// Un build en cours : le journal est relu toutes les 3 secondes
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => { if (data.value && (data.value.status === 'building' || data.value.status === 'queued')) refresh() }, 3000) })
onBeforeUnmount(() => { if (timer) clearInterval(timer) })

async function cancel() {
  if (await run(`/api/admin/deployments/${id}/cancel`, { success: 'Deployment cancelled.' })) await refresh()
}

const tone = (value: string) => (value === 'deployed' ? 'ok' : value === 'failed' ? 'danger' : value === 'queued' ? 'warn' : 'info')
const stepTone = (value: string) => (value === 'done' ? 'ok' : value === 'failed' ? 'danger' : value === 'running' ? 'info' : 'muted')
</script>

<template>
  <div v-if="data" class="adm-page">
    <NuxtLink to="/admin/deployments" class="adm-muted back"><AppIcon name="arrowLeft" :size="13" /> Deployments</NuxtLink>

    <header class="adm-head">
      <div>
        <h2>{{ data.project }}</h2>
        <p class="adm-sub"><span class="adm-mono">{{ data.id }}</span> · {{ adminDate(data.createdAt) }}</p>
        <p class="adm-actions" style="margin-top: 6px"><AdminPill :tone="tone(data.status)" :label="data.status" /></p>
      </div>
      <div class="adm-actions">
        <NuxtLink v-if="data.projectId" :to="`/admin/projects/${data.projectId}`" class="btn btn-small">Project</NuxtLink>
        <button v-if="data.status === 'queued' || data.status === 'building'" type="button" class="btn btn-small btn-ghost-danger" :disabled="busy" @click="cancel">Cancel</button>
      </div>
    </header>

    <section class="adm-card">
      <dl class="adm-kv">
        <div><dt>Owner</dt><dd><NuxtLink v-if="data.owner" :to="`/admin/users/${data.owner.id}`" class="adm-link">{{ data.owner.name }}</NuxtLink><span v-else class="adm-muted">—</span></dd></div>
        <div><dt>Branch</dt><dd>{{ data.branch || '—' }}</dd></div>
        <div><dt>Commit</dt><dd class="adm-mono">{{ data.commit || '—' }}</dd></div>
        <div><dt>Duration</dt><dd>{{ data.duration && data.duration !== '—' ? data.duration : '—' }}</dd></div>
        <div><dt>Picked up by the worker</dt><dd>{{ data.claimedAt ? adminAgo(data.claimedAt) : 'not yet' }}</dd></div>
        <div><dt>URL</dt><dd><a v-if="data.url" :href="data.url" target="_blank" rel="noopener" class="adm-link">{{ data.url }}</a><span v-else class="adm-muted">—</span></dd></div>
      </dl>
    </section>

    <section v-if="Array.isArray(data.steps) && data.steps.length" class="adm-card">
      <h3>Steps</h3>
      <div class="adm-actions" style="gap: 8px">
        <span v-for="step in data.steps" :key="step.key ?? step.label" class="adm-actions" style="gap: 6px">
          <AdminPill :tone="stepTone(step.status)" :label="`${step.label ?? step.key}${step.duration && step.duration !== '—' ? ` · ${step.duration}` : ''}`" />
        </span>
      </div>
    </section>

    <section class="adm-card">
      <h3>Build log</h3>
      <div v-if="Array.isArray(data.logs) && data.logs.length" class="adm-log" role="log" aria-label="Build log">
        <div v-for="(line, index) in data.logs" :key="index"><span class="t">{{ line.time }}</span><span :class="line.tone">{{ line.message }}</span></div>
      </div>
      <p v-else class="adm-muted">No output yet.</p>
    </section>
  </div>

  <div v-else-if="error" class="adm-banner danger" role="alert">{{ errorText(error, 'This deployment does not exist.') }}</div>
</template>

<style scoped>
.back {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  width: fit-content;
}
</style>
